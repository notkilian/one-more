import crypto from 'node:crypto';
import type { Client } from '@libsql/client';
import { audit } from './audit';
import { all, one, run, withWriteTx, type Queryable } from './db';
import { AppError } from './errors';
import type { FriendshipRow, UserRow } from './rows';
import type { UserSearchResult } from '@/lib/types';

export async function getFriendIdSet(q: Queryable, userId: string): Promise<Set<string>> {
  const rows = await all<{ user_id: string; friend_id: string }>(
    q,
    `SELECT user_id, friend_id FROM friendships
     WHERE status = 'ACCEPTED' AND (user_id = ? OR friend_id = ?)`,
    [userId, userId],
  );
  return new Set(rows.map((r) => (r.user_id === userId ? r.friend_id : r.user_id)));
}

export async function relationBetween(
  q: Queryable,
  viewerId: string,
  otherId: string,
): Promise<'friends' | 'incoming' | 'outgoing' | 'none'> {
  if (viewerId === otherId) return 'none';
  const row = await one<FriendshipRow>(
    q,
    `SELECT * FROM friendships
     WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)
     ORDER BY created_at DESC LIMIT 1`,
    [viewerId, otherId, otherId, viewerId],
  );
  if (!row || row.status === 'DECLINED') return 'none';
  if (row.status === 'ACCEPTED') return 'friends';
  return row.user_id === viewerId ? 'outgoing' : 'incoming';
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export async function searchUsers(q: Queryable, viewerId: string, rawQuery: string): Promise<UserSearchResult[]> {
  const query = rawQuery.trim().replace(/^@+/, '').toLowerCase();
  if (query.length < 2) return [];
  const pattern = `${escapeLike(query)}%`;
  const rows = await all<Pick<UserRow, 'id' | 'tag' | 'display_name' | 'avatar'>>(
    q,
    `SELECT id, tag, display_name, avatar FROM users
     WHERE tag_lower LIKE ? ESCAPE '\\' AND id <> ?
     ORDER BY CASE WHEN tag_lower = ? THEN 0 ELSE 1 END, tag_lower ASC
     LIMIT 12`,
    [pattern, viewerId, query],
  );
  const results: UserSearchResult[] = [];
  for (const row of rows) {
    const friendship = await one<FriendshipRow>(
      q,
      `SELECT * FROM friendships
       WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)
       ORDER BY created_at DESC LIMIT 1`,
      [viewerId, row.id, row.id, viewerId],
    );
    let relation: UserSearchResult['relation'] = 'none';
    let friendshipId: string | null = null;
    if (friendship && friendship.status === 'ACCEPTED') {
      relation = 'friends';
    } else if (friendship && friendship.status === 'PENDING') {
      relation = friendship.user_id === viewerId ? 'outgoing' : 'incoming';
      friendshipId = friendship.id;
    }
    results.push({
      id: row.id,
      tag: row.tag,
      displayName: row.display_name,
      avatar: row.avatar,
      relation,
      friendshipId,
    });
  }
  return results;
}

export async function sendFriendRequest(
  db: Client,
  fromUserId: string,
  toUserId: string,
  now: number,
  ipHash?: string,
): Promise<{ status: 'PENDING' | 'ACCEPTED'; friendshipId: string }> {
  if (fromUserId === toUserId) {
    throw new AppError('CANNOT_ADD_SELF', 400, "You can't add yourself.");
  }
  return withWriteTx(db, async (tx) => {
    const target = await one<{ id: string }>(tx, 'SELECT id FROM users WHERE id = ?', [toUserId]);
    if (!target) throw new AppError('USER_NOT_FOUND', 404, 'That player does not exist.');

    const existing = await all<FriendshipRow>(
      tx,
      `SELECT * FROM friendships
       WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)`,
      [fromUserId, toUserId, toUserId, fromUserId],
    );

    const accepted = existing.find((row) => row.status === 'ACCEPTED');
    if (accepted) throw new AppError('ALREADY_FRIENDS', 409, 'You are already friends.');

    const pending = existing.find((row) => row.status === 'PENDING');
    if (pending) {
      if (pending.user_id === fromUserId) {
        throw new AppError('REQUEST_PENDING', 409, 'You already sent a request. Wait for an answer.');
      }
      // The other person already asked us: sending a request accepts it.
      await run(tx, `UPDATE friendships SET status = 'ACCEPTED', responded_at = ? WHERE id = ?`, [now, pending.id]);
      await audit(tx, {
        userId: fromUserId,
        type: 'friend.accepted',
        detail: { otherUserId: toUserId, friendshipId: pending.id, autoAccepted: true },
        ipHash,
        now,
      });
      return { status: 'ACCEPTED' as const, friendshipId: pending.id };
    }

    // Clean up declined history in either direction, then send a fresh request.
    if (existing.length > 0) {
      await run(
        tx,
        `DELETE FROM friendships WHERE status = 'DECLINED' AND ((user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?))`,
        [fromUserId, toUserId, toUserId, fromUserId],
      );
    }

    const friendshipId = crypto.randomUUID();
    await run(
      tx,
      `INSERT INTO friendships (id, user_id, friend_id, status, created_at, responded_at) VALUES (?, ?, ?, 'PENDING', ?, NULL)`,
      [friendshipId, fromUserId, toUserId, now],
    );
    await audit(tx, {
      userId: fromUserId,
      type: 'friend.requested',
      detail: { toUserId, friendshipId },
      ipHash,
      now,
    });
    return { status: 'PENDING' as const, friendshipId };
  });
}

export async function respondFriendRequest(
  db: Client,
  userId: string,
  friendshipId: string,
  action: 'accept' | 'decline',
  now: number,
  ipHash?: string,
): Promise<{ status: 'ACCEPTED' | 'DECLINED' }> {
  return withWriteTx(db, async (tx) => {
    const row = await one<FriendshipRow>(tx, 'SELECT * FROM friendships WHERE id = ?', [friendshipId]);
    if (!row) throw new AppError('REQUEST_NOT_FOUND', 404, 'That friend request no longer exists.');
    if (row.friend_id !== userId) {
      throw new AppError('NOT_ALLOWED', 403, 'Only the person who received the request can answer it.');
    }
    if (row.status !== 'PENDING') {
      throw new AppError('REQUEST_CLOSED', 409, 'That request was already handled.');
    }
    const status = action === 'accept' ? 'ACCEPTED' : 'DECLINED';
    await run(tx, 'UPDATE friendships SET status = ?, responded_at = ? WHERE id = ?', [status, now, friendshipId]);
    await audit(tx, {
      userId,
      type: action === 'accept' ? 'friend.accepted' : 'friend.declined',
      detail: { otherUserId: row.user_id, friendshipId },
      ipHash,
      now,
    });
    return { status };
  });
}

export async function removeFriendship(
  db: Client,
  userId: string,
  friendshipId: string,
  now: number,
  ipHash?: string,
): Promise<void> {
  await withWriteTx(db, async (tx) => {
    const row = await one<FriendshipRow>(tx, 'SELECT * FROM friendships WHERE id = ?', [friendshipId]);
    if (!row) throw new AppError('REQUEST_NOT_FOUND', 404, 'That connection no longer exists.');
    if (row.user_id !== userId && row.friend_id !== userId) {
      throw new AppError('NOT_ALLOWED', 403, 'You can only remove your own connections.');
    }
    await run(tx, 'DELETE FROM friendships WHERE id = ?', [friendshipId]);
    const otherUserId = row.user_id === userId ? row.friend_id : row.user_id;
    const type = row.status === 'ACCEPTED' ? 'friend.removed' : row.user_id === userId ? 'friend.request_cancelled' : 'friend.request_declined';
    await audit(tx, { userId, type, detail: { otherUserId, friendshipId }, ipHash, now });
  });
}
