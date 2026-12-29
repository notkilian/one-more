import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Client } from '@libsql/client';
import { zonedToUtc } from '@/lib/challenge';
import { generateRecoveryCode } from '@/lib/recovery';
import {
  SESSION_TTL_MS,
  listSessionHashes,
  markCalibrated,
  readSession,
  registerUser,
  restoreAccount,
  revokeSession,
  sha256Hex,
  updateProfile,
} from '@/lib/server/auth';
import { ensureChallengeState, startTraining, submitTraining } from '@/lib/server/challenge-service';
import { all, createDatabase, one } from '@/lib/server/db';
import {
  getChallengeOverview,
  getDashboardData,
  getFriendsPageData,
  getProfileData,
} from '@/lib/server/read-models';
import { relationBetween, removeFriendship, respondFriendRequest, searchUsers, sendFriendRequest } from '@/lib/server/friends';
import type { ProgressRow, TrainingSessionRow, UserRow } from '@/lib/server/rows';

const T = (y: number, m: number, d: number, h = 0, min = 0, s = 0, ms = 0) => zonedToUtc(y, m, d, h, min, s, ms);
const META = { ipHash: 'test-ip', userAgent: 'vitest' };

let db: Client;
let tmpDir: string;
const openDbs: Client[] = [];

beforeAll(() => {
  process.env.APP_SECRET = 'test-secret-0123456789abcdef0123456789abcdef';
});

afterEach(async () => {
  for (const c of openDbs.splice(0)) c.close();
  if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
});

async function freshDb(): Promise<Client> {
  tmpDir = mkdtempSync(path.join(os.tmpdir(), 'onemore-test-'));
  db = await createDatabase(`file:${path.join(tmpDir, 'test.db')}`);
  openDbs.push(db);
  return db;
}

async function newUser(tag: string, now: number, displayName = tag[0].toUpperCase() + tag.slice(1)) {
  return registerUser(db, { displayName, tag, avatar: 'cobalt:steps' }, META, now);
}

async function completeDayWithTraining(userId: string, now: number, reps: number) {
  const session = await startTraining(db, userId, now);
  const durations = Array.from({ length: reps }, () => 800);
  const elapsed = reps * 1000 + 2000;
  return submitTraining(db, userId, { sessionId: session.sessionId, repetitions: reps, repDurationsMs: durations }, now + elapsed);
}

describe('accounts, sessions and recovery codes', () => {
  it('registers a user, stores only hashes, and keeps sessions server-side', async () => {
    await freshDb();
    const now = T(2026, 1, 1, 12);
    const alice = await newUser('alice', now, 'Alice Runner');

    expect(alice.user).toMatchObject({ tag: 'alice', displayName: 'Alice Runner', status: 'ACTIVE', challengeYear: 2026 });
    expect(alice.user.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(alice.recoveryCode).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){5}$/);
    expect(alice.lateJoin).toBe(false);

    const row = await one<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [alice.user.id]);
    expect(row?.recovery_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.recovery_hash).not.toContain(alice.recoveryCode.replace(/-/g, ''));

    const hashes = await listSessionHashes(db, alice.user.id);
    expect(hashes).toEqual([sha256Hex(alice.session.token)]);
    expect(hashes).not.toContain(alice.session.token);

    const read = await readSession(db, alice.session.token, now + 5_000);
    expect(read?.user.id).toBe(alice.user.id);
    expect(read?.user.recovery_hash).toBeTruthy();
    expect(await readSession(db, 'not-a-real-token', now + 5_000)).toBeNull();

    // Sessions expire on the server.
    expect(await readSession(db, alice.session.token, now + SESSION_TTL_MS + 1)).toBeNull();
    expect(await listSessionHashes(db, alice.user.id)).toEqual([]);
  });

  it('rejects duplicate tags case-insensitively and validates input', async () => {
    await freshDb();
    const now = T(2026, 1, 1, 12);
    const alice = await newUser('alice', now);

    await expect(newUser('ALICE', now + 1000)).rejects.toMatchObject({ code: 'TAG_TAKEN', status: 409 });
    await expect(registerUser(db, { displayName: 'X', tag: 'valid_tag', avatar: 'cobalt:steps' }, META, now)).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(registerUser(db, { displayName: 'Valid Name', tag: '1bad', avatar: 'cobalt:steps' }, META, now)).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(registerUser(db, { displayName: 'Valid Name', tag: 'valid_tag', avatar: 'nope' }, META, now)).rejects.toMatchObject({ code: 'VALIDATION' });

    // A failed registration must not leave a user or session behind.
    expect((await all(db, 'SELECT id FROM users')).length).toBe(1);
    expect((await all(db, 'SELECT id FROM sessions')).length).toBe(1);

    // Tags and avatars can be changed later; uniqueness still applies.
    const bob = await newUser('bob', now + 2000);
    const updated = await updateProfile(db, bob.user.id, { tag: 'bobby', displayName: 'Bob B', avatar: 'amber:grid' }, META, now + 3000);
    expect(updated).toMatchObject({ tag: 'bobby', displayName: 'Bob B', avatar: 'amber:grid' });
    await expect(updateProfile(db, bob.user.id, { tag: 'alice' }, META, now + 4000)).rejects.toMatchObject({ code: 'TAG_TAKEN' });
    expect(alice.user.tag).toBe('alice');
  });

  it('restores an account repeatedly with the same code and rate-limits guessing', async () => {
    await freshDb();
    const now = T(2026, 1, 1, 12);
    const alice = await newUser('alice', now);

    const first = await restoreAccount(db, { code: alice.recoveryCode.toLowerCase().replace(/-/g, ' ') }, { ...META, ipHash: 'device-2' }, now + 1000);
    expect(first.user.id).toBe(alice.user.id);
    expect(first.session.token).not.toBe(alice.session.token);
    const second = await restoreAccount(db, { code: alice.recoveryCode }, { ...META, ipHash: 'device-3' }, now + 2000);
    expect(second.user.id).toBe(alice.user.id);
    expect(second.session.token).not.toBe(first.session.token);

    // Three independent valid sessions exist and old ones are not invalidated.
    expect((await readSession(db, alice.session.token, now + 3000))?.user.id).toBe(alice.user.id);
    expect((await readSession(db, first.session.token, now + 3000))?.user.id).toBe(alice.user.id);
    expect((await readSession(db, second.session.token, now + 3000))?.user.id).toBe(alice.user.id);

    // Logout only revokes the session it was called with.
    await revokeSession(db, first.session.token);
    expect(await readSession(db, first.session.token, now + 4000)).toBeNull();
    expect((await readSession(db, second.session.token, now + 4000))?.user.id).toBe(alice.user.id);

    // Another account's code never opens Alice's account.
    const bob = await newUser('bob', now + 5000);
    const bobRestore = await restoreAccount(db, { code: bob.recoveryCode }, { ...META, ipHash: 'device-4' }, now + 6000);
    expect(bobRestore.user.id).toBe(bob.user.id);
    expect(bobRestore.user.id).not.toBe(alice.user.id);

    // Guessing is rate-limited per IP; failures are logged.
    const wrong = generateRecoveryCode();
    for (let i = 0; i < 8; i++) {
      await expect(
        restoreAccount(db, { code: wrong }, { ...META, ipHash: 'brute-force-ip' }, now + 10_000 + i),
      ).rejects.toMatchObject({ code: 'RESTORE_FAILED', status: 401 });
    }
    await expect(
      restoreAccount(db, { code: wrong }, { ...META, ipHash: 'brute-force-ip' }, now + 20_000),
    ).rejects.toMatchObject({ code: 'RATE_LIMITED', status: 429 });

    const attempts = await all<{ success: number; reason: string }>(
      db,
      'SELECT success, reason FROM recovery_attempts WHERE ip_hash = ? ORDER BY id',
      ['brute-force-ip'],
    );
    expect(attempts.filter((a) => a.success === 0)).toHaveLength(9);
    expect(attempts[8].reason).toBe('rate_limited');

    // Rate limiting one IP does not lock the legitimate owner out.
    const third = await restoreAccount(db, { code: alice.recoveryCode }, { ...META, ipHash: 'device-5' }, now + 30_000);
    expect(third.user.id).toBe(alice.user.id);
    // Invalid formats are rejected and logged too.
    await expect(restoreAccount(db, { code: 'short' }, { ...META, ipHash: 'format-ip' }, now + 31_000)).rejects.toMatchObject({ code: 'RESTORE_FAILED' });
    expect((await all(db, `SELECT reason FROM recovery_attempts WHERE ip_hash = 'format-ip'`))[0]).toEqual({ reason: 'invalid_format' });
  });
});

describe('late join and Last Man Standing deadlines', () => {
  it('eliminates late registrants because missed days can never be made up', async () => {
    await freshDb();
    const now = T(2026, 1, 3, 10);
    const late = await newUser('latecomer', now);
    expect(late.lateJoin).toBe(true);
    expect(late.user).toMatchObject({ status: 'ELIMINATED', eliminatedDay: 1, joinedDay: 3, lastSuccessfulDay: 0, totalPushups: 0 });
    expect(late.user.eliminatedAt).toBe(T(2026, 1, 2, 0, 0, 0));

    await expect(startTraining(db, late.user.id, now + 1000)).rejects.toMatchObject({ code: 'ELIMINATED', status: 403 });

    const dash = await getDashboardData(db, late.user.id, now + 2000);
    expect(dash.today).toBeNull();
    expect(dash.user.status).toBe('ELIMINATED');
    expect(dash.stats).toMatchObject({ totalPlayers: 1, activePlayers: 0, eliminatedPlayers: 1 });
    expect(dash.nextChallenge).toEqual({ year: 2027, startAt: T(2027, 1, 1) });

    const overview = await getChallengeOverview(db, late.user.id, 'all', 'lastDay', now + 3000);
    expect(overview.participants).toHaveLength(1);
    expect(overview.participants[0].status).toBe('ELIMINATED');
    expect(overview.eliminatedDistribution.find((d) => d.day === 1)?.count).toBe(1);
  });

  it('eliminates exactly at midnight, rejects late submissions, and never allows a comeback', async () => {
    await freshDb();
    const day1 = T(2026, 1, 1, 10);
    const alice = await newUser('alice', day1);
    const bob = await newUser('bob', day1);
    await expect(startTraining(db, alice.user.id, day1 + 500)).rejects.toMatchObject({ code: 'NOT_CALIBRATED' });
    await markCalibrated(db, alice.user.id, day1 + 1000);

    const session = await startTraining(db, alice.user.id, T(2026, 1, 1, 10, 5, 0));
    expect(session).toMatchObject({ target: 1, remaining: 1, challengeDay: 1 });
    const result = await submitTraining(
      db,
      alice.user.id,
      { sessionId: session.sessionId, repetitions: 1, repDurationsMs: [1200] },
      T(2026, 1, 1, 10, 5, 3),
    );
    expect(result).toMatchObject({ outcome: 'ACCEPTED', accepted: true, repetitions: 1 });
    expect(result.progress).toMatchObject({ target: 1, completed: 1, remaining: 0, status: 'COMPLETED' });
    expect(result.user).toMatchObject({ status: 'DAY_COMPLETED', lastSuccessfulDay: 1, totalPushups: 1, streakBest: 1 });

    // Retrying the same upload is idempotent.
    const duplicate = await submitTraining(
      db,
      alice.user.id,
      { sessionId: session.sessionId, repetitions: 1, repDurationsMs: [1200] },
      T(2026, 1, 1, 10, 5, 10),
    );
    expect(duplicate).toMatchObject({ outcome: 'DUPLICATE', accepted: true });
    const aliceRow = await one<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [alice.user.id]);
    expect(aliceRow?.total_pushups).toBe(1);
    expect((await all(db, 'SELECT id FROM training_sessions')).length).toBe(1);
    await expect(startTraining(db, alice.user.id, T(2026, 1, 1, 10, 6, 0))).rejects.toMatchObject({ code: 'ALREADY_COMPLETED' });

    // One millisecond before midnight nobody has missed day 1 yet.
    const beforeMidnight = T(2026, 1, 2, 0, 0, 0) - 1;
    await ensureChallengeState(db, beforeMidnight);
    expect((await one<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [bob.user.id]))?.challenge_status).toBe('ACTIVE');

    // At exactly 00:00:00 UTC+01:00 on 2 January Bob is out.
    const atMidnight = T(2026, 1, 2, 0, 0, 0);
    await ensureChallengeState(db, atMidnight);
    const bobRow = await one<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [bob.user.id]);
    expect(bobRow).toMatchObject({ challenge_status: 'ELIMINATED', eliminated_day: 1, eliminated_at: atMidnight });
    const bobProgress = await one<ProgressRow>(
      db,
      'SELECT * FROM daily_progress WHERE user_id = ? AND challenge_day = 1',
      [bob.user.id],
    );
    expect(bobProgress?.status).toBe('MISSED');
    await expect(startTraining(db, bob.user.id, atMidnight + 1000)).rejects.toMatchObject({ code: 'ELIMINATED' });

    // Alice survived and her badge resets for day 2.
    const aliceDay2 = await one<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [alice.user.id]);
    expect(aliceDay2).toMatchObject({ challenge_status: 'ACTIVE', last_successful_day: 1, eliminated_day: null });
    const dash = await getDashboardData(db, alice.user.id, T(2026, 1, 2, 9));
    expect(dash.challenge).toMatchObject({ day: 2, target: 2 });
    expect(dash.today).toMatchObject({ completed: 0, remaining: 2, status: 'PENDING' });
    expect(dash.streak.current).toBe(1);

    // A set started just before midnight but received after midnight is too late.
    const lateStart = T(2026, 1, 2, 23, 59, 50);
    const lateSession = await startTraining(db, alice.user.id, lateStart);
    const lateSubmit = await submitTraining(
      db,
      alice.user.id,
      { sessionId: lateSession.sessionId, repetitions: 2, repDurationsMs: [800, 800] },
      T(2026, 1, 3, 0, 0, 1),
    );
    expect(lateSubmit).toMatchObject({ outcome: 'EXPIRED', accepted: false, repetitions: 0 });
    expect(lateSubmit.user?.status).toBe('ELIMINATED');

    const aliceFinal = await one<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [alice.user.id]);
    expect(aliceFinal).toMatchObject({
      challenge_status: 'ELIMINATED',
      last_successful_day: 1,
      total_pushups: 1,
      eliminated_day: 2,
      eliminated_at: T(2026, 1, 3, 0, 0, 0),
    });
    const stored = await one<TrainingSessionRow>(db, 'SELECT * FROM training_sessions WHERE id = ?', [lateSession.sessionId]);
    expect(stored).toMatchObject({ status: 'EXPIRED', verification_status: 'REJECTED', repetitions: 0 });
    await expect(startTraining(db, alice.user.id, T(2026, 1, 3, 0, 0, 2))).rejects.toMatchObject({ code: 'ELIMINATED' });
  });
});

describe('training plausibility, offline sync and duplicate protection', () => {
  it('validates counts and metadata, accepts partial and offline sets, and settles the day once', async () => {
    await freshDb();
    const day1 = T(2026, 1, 1, 12);
    const alice = await newUser('alice', day1);
    await markCalibrated(db, alice.user.id, day1 + 1000);

    const d1 = await completeDayWithTraining(alice.user.id, day1 + 2000, 1);
    expect(d1.outcome).toBe('ACCEPTED');
    const day2 = T(2026, 1, 2, 12);
    const d2 = await completeDayWithTraining(alice.user.id, day2, 2);
    expect(d2.outcome).toBe('ACCEPTED');
    expect(d2.user).toMatchObject({ status: 'DAY_COMPLETED', lastSuccessfulDay: 2, totalPushups: 3, streakBest: 2 });

    const day3 = T(2026, 1, 3, 12);

    // Claiming more than the remaining target.
    const s1 = await startTraining(db, alice.user.id, day3);
    const over = await submitTraining(
      db,
      alice.user.id,
      { sessionId: s1.sessionId, repetitions: 4, repDurationsMs: [800, 800, 800, 800] },
      day3 + 10_000,
    );
    expect(over).toMatchObject({ outcome: 'REJECTED', accepted: false });
    expect(over.message).toMatch(/remain/i);

    // Physically implausible speed.
    const s2 = await startTraining(db, alice.user.id, day3 + 20_000);
    const fast = await submitTraining(
      db,
      alice.user.id,
      { sessionId: s2.sessionId, repetitions: 3, repDurationsMs: [700, 700, 700] },
      day3 + 21_000,
    );
    expect(fast.outcome).toBe('REJECTED');
    expect(fast.progress.completed).toBe(0);

    // A queued offline set that reaches the server before the deadline is accepted.
    const offlineStart = day3 + 30_000;
    const s3 = await startTraining(db, alice.user.id, offlineStart);
    const offlineSubmitAt = offlineStart + 30 * 60 * 1000;
    const offline = await submitTraining(
      db,
      alice.user.id,
      { sessionId: s3.sessionId, repetitions: 2, repDurationsMs: [3000, 3500] },
      offlineSubmitAt,
    );
    expect(offline).toMatchObject({ outcome: 'ACCEPTED', accepted: true, repetitions: 2 });
    expect(offline.progress).toMatchObject({ target: 3, completed: 2, remaining: 1, status: 'PENDING' });
    expect(offline.user).toMatchObject({ status: 'ACTIVE', lastSuccessfulDay: 2, totalPushups: 5, streakBest: 2 });

    // Missing timing metadata.
    const s4 = await startTraining(db, alice.user.id, day3 + 31 * 60 * 1000);
    const missing = await submitTraining(
      db,
      alice.user.id,
      { sessionId: s4.sessionId, repetitions: 1, repDurationsMs: [] },
      day3 + 31 * 60 * 1000 + 5000,
    );
    expect(missing.outcome).toBe('REJECTED');
    expect(missing.message).toMatch(/metadata/i);

    // Discarding a set changes nothing.
    const s5 = await startTraining(db, alice.user.id, day3 + 32 * 60 * 1000);
    const discarded = await submitTraining(
      db,
      alice.user.id,
      { sessionId: s5.sessionId, repetitions: 0, repDurationsMs: [] },
      day3 + 32 * 60 * 1000 + 2000,
    );
    expect(discarded.outcome).toBe('CANCELLED');
    expect(discarded.progress.completed).toBe(2);

    // One more rep finishes day 3.
    const s6 = await startTraining(db, alice.user.id, day3 + 33 * 60 * 1000);
    const final = await submitTraining(
      db,
      alice.user.id,
      { sessionId: s6.sessionId, repetitions: 1, repDurationsMs: [1500] },
      day3 + 33 * 60 * 1000 + 4000,
    );
    expect(final).toMatchObject({ outcome: 'ACCEPTED', accepted: true, repetitions: 1 });
    expect(final.progress).toMatchObject({ target: 3, completed: 3, remaining: 0, status: 'COMPLETED' });
    expect(final.user).toMatchObject({ status: 'DAY_COMPLETED', lastSuccessfulDay: 3, totalPushups: 6, streakBest: 3 });

    // Retry of the final set is idempotent.
    const retry = await submitTraining(
      db,
      alice.user.id,
      { sessionId: s6.sessionId, repetitions: 1, repDurationsMs: [1500] },
      day3 + 34 * 60 * 1000,
    );
    expect(retry).toMatchObject({ outcome: 'DUPLICATE', accepted: true });
    expect(retry.user?.totalPushups).toBe(6);

    // Another account cannot submit someone else's session.
    const bob = await newUser('bob', day3 + 35 * 60 * 1000);
    await expect(
      submitTraining(db, bob.user.id, { sessionId: s6.sessionId, repetitions: 1, repDurationsMs: [1500] }, day3 + 36 * 60 * 1000),
    ).rejects.toMatchObject({ code: 'SESSION_NOT_FOUND', status: 404 });

    // Accepted training records reconcile with the user's total.
    const accepted = await all<{ repetitions: number }>(
      db,
      `SELECT repetitions FROM training_sessions WHERE user_id = ? AND status = 'COMPLETED'`,
      [alice.user.id],
    );
    expect(accepted.reduce((sum, s) => sum + s.repetitions, 0)).toBe(6);

    // Profile statistics are computed from stored progress, not client claims.
    const profile = await getProfileData(db, alice.user.id, { tag: 'alice' }, day3 + 40 * 60 * 1000);
    expect(profile?.stats).toMatchObject({
      completedDays: 3,
      missedDays: 0,
      totalPushups: 6,
      avgPerDay: 2,
      currentStreak: 3,
      bestStreak: 3,
      successRate: 1,
    });
    expect(profile?.calendar[2].status).toBe('completed');
    expect(profile?.calendar[3].status).toBe('upcoming');
  });
});

describe('friends', () => {
  it('handles search, requests, accepts, declines, cancels and removals', async () => {
    await freshDb();
    const now = T(2026, 1, 1, 9);
    const alice = await newUser('alice', now, 'Alice A');
    const bob = await newUser('bob', now, 'Bob B');
    const carol = await newUser('carol', now, 'Carol C');
    await markCalibrated(db, alice.user.id, now + 100);
    await markCalibrated(db, bob.user.id, now + 100);

    expect((await searchUsers(db, alice.user.id, 'BO')).map((u) => [u.tag, u.relation])).toEqual([['bob', 'none']]);
    expect((await searchUsers(db, alice.user.id, 'a')).length).toBe(0);

    const request = await sendFriendRequest(db, alice.user.id, bob.user.id, now + 1000, META.ipHash);
    expect(request.status).toBe('PENDING');
    await expect(sendFriendRequest(db, alice.user.id, bob.user.id, now + 1500)).rejects.toMatchObject({ code: 'REQUEST_PENDING' });
    await expect(sendFriendRequest(db, alice.user.id, alice.user.id, now + 1600)).rejects.toMatchObject({ code: 'CANNOT_ADD_SELF' });
    await expect(respondFriendRequest(db, carol.user.id, request.friendshipId, 'accept', now + 1700)).rejects.toMatchObject({ code: 'NOT_ALLOWED' });

    // Bob sees the incoming request.
    const bobFriendsBefore = await getFriendsPageData(db, bob.user.id, now + 2000);
    expect(bobFriendsBefore.incoming).toHaveLength(1);
    expect(bobFriendsBefore.incoming[0].user.tag).toBe('alice');

    await respondFriendRequest(db, bob.user.id, request.friendshipId, 'accept', now + 3000, META.ipHash);
    expect(await relationBetween(db, alice.user.id, bob.user.id)).toBe('friends');
    await expect(sendFriendRequest(db, alice.user.id, bob.user.id, now + 3100)).rejects.toMatchObject({ code: 'ALREADY_FRIENDS' });

    // Friend list shows today's status; Alice finishes, Bob has not.
    const d1 = await completeDayWithTraining(alice.user.id, now + 4000, 1);
    expect(d1.outcome).toBe('ACCEPTED');
    const bobView = await getFriendsPageData(db, bob.user.id, now + 10_000);
    expect(bobView.friends).toHaveLength(1);
    expect(bobView.friends[0]).toMatchObject({ tag: 'alice', category: 'done', todayCompleted: 1, todayTarget: 1, currentStreak: 1 });
    expect(bobView.counts).toEqual({ training: 0, done: 1, eliminated: 0 });
    const aliceView = await getFriendsPageData(db, alice.user.id, now + 10_000);
    expect(aliceView.friends[0]).toMatchObject({ tag: 'bob', category: 'training', todayCompleted: 0 });
    expect(aliceView.counts).toEqual({ training: 1, done: 0, eliminated: 0 });

    // Carol requests Alice; Alice declines. Carol can ask again, then cancels.
    const carolReq = await sendFriendRequest(db, carol.user.id, alice.user.id, now + 11_000);
    let aliceView2 = await getFriendsPageData(db, alice.user.id, now + 12_000);
    expect(aliceView2.incoming.map((r) => r.user.tag)).toEqual(['carol']);
    await respondFriendRequest(db, alice.user.id, carolReq.friendshipId, 'decline', now + 13_000);
    expect(await relationBetween(db, carol.user.id, alice.user.id)).toBe('none');
    await expect(respondFriendRequest(db, alice.user.id, carolReq.friendshipId, 'accept', now + 13_500)).rejects.toMatchObject({ code: 'REQUEST_CLOSED' });

    const carolReq2 = await sendFriendRequest(db, carol.user.id, alice.user.id, now + 14_000);
    expect(carolReq2.status).toBe('PENDING');
    await removeFriendship(db, carol.user.id, carolReq2.friendshipId, now + 15_000);
    expect(await relationBetween(db, carol.user.id, alice.user.id)).toBe('none');

    // A pending request sent to someone who already requested you auto-accepts.
    const bobToCarol = await sendFriendRequest(db, bob.user.id, carol.user.id, now + 16_000);
    expect(bobToCarol.status).toBe('PENDING');
    const carolToBob = await sendFriendRequest(db, carol.user.id, bob.user.id, now + 17_000);
    expect(carolToBob).toEqual({ status: 'ACCEPTED', friendshipId: bobToCarol.friendshipId });

    // Alice unfriends Bob, then can send a fresh request.
    const aliceView3 = await getFriendsPageData(db, alice.user.id, now + 18_000);
    const bobRow = await one<{ id: string }>(
      db,
      `SELECT id FROM friendships WHERE status = 'ACCEPTED' AND ((user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?))`,
      [alice.user.id, bob.user.id, bob.user.id, alice.user.id],
    );
    await removeFriendship(db, alice.user.id, bobRow!.id, now + 19_000);
    expect(await relationBetween(db, alice.user.id, bob.user.id)).toBe('none');
    expect((await sendFriendRequest(db, alice.user.id, bob.user.id, now + 20_000)).status).toBe('PENDING');
    expect(aliceView3.friends).toHaveLength(1);

    // Once Bob misses day 1 he moves into the eliminated group for Carol.
    await ensureChallengeState(db, T(2026, 1, 2, 0, 0, 0));
    const carolView = await getFriendsPageData(db, carol.user.id, T(2026, 1, 2, 9));
    expect(carolView.friends.find((f) => f.tag === 'bob')).toMatchObject({ category: 'eliminated', status: 'ELIMINATED' });
    expect(carolView.counts.eliminated).toBe(1);
  });
});

describe('year rollover, winners and leap years', () => {
  it('archives winners and eliminated players, supports multiple winners, and starts the next year fresh', async () => {
    await freshDb();
    const start2028 = T(2028, 1, 1, 0, 10);
    const w1 = await newUser('winnerone', start2028);
    const w2 = await newUser('winnertwo', start2028);
    const loser = await newUser('earlyout', start2028);
    for (const id of [w1.user.id, w2.user.id, loser.user.id]) {
      await markCalibrated(db, id, start2028);
    }

    // Loser completes day 1 only.
    expect((await completeDayWithTraining(loser.user.id, T(2028, 1, 1, 8), 1)).outcome).toBe('ACCEPTED');

    // Winners complete all 366 days of the leap year.
    for (let day = 1; day <= 366; day++) {
      const now = T(2028, 1, 1, 10) + (day - 1) * 86_400_000;
      for (const id of [w1.user.id, w2.user.id]) {
        const result = await completeDayWithTraining(id, now, day);
        expect(result.outcome, `day ${day}`).toBe('ACCEPTED');
        expect(result.accepted).toBe(true);
      }
      if (day === 1) {
        // Day 2 begins: the loser is eliminated.
        await ensureChallengeState(db, T(2028, 1, 2, 0, 0, 0));
      }
    }

    // One millisecond before 2029 both winners are still active with 366 days done.
    const lastMoment = T(2029, 1, 1, 0, 0, 0) - 1;
    await ensureChallengeState(db, lastMoment);
    const beforeRoll = await one<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [w1.user.id]);
    expect(beforeRoll).toMatchObject({ challenge_status: 'WINNER', last_successful_day: 366, total_pushups: 67_161, streak_best: 366 });
    const liveWinnerProfile = await getProfileData(db, w1.user.id, { tag: 'winnerone' }, lastMoment);
    expect(liveWinnerProfile?.user).toMatchObject({ status: 'WINNER', lastSuccessfulDay: 366 });
    const liveWinnerBoard = await getChallengeOverview(db, w2.user.id, 'all', 'lastDay', lastMoment);
    const winnerRows = liveWinnerBoard.participants.filter((p) => [w1.user.id, w2.user.id].includes(p.id));
    expect(winnerRows.map((p) => [p.status, p.category])).toEqual([
      ['WINNER', 'done'],
      ['WINNER', 'done'],
    ]);

    // New Year midnight UTC+01:00 rolls the challenge.
    const rolloverAt = T(2029, 1, 1, 0, 0, 0);
    const ctx = await ensureChallengeState(db, rolloverAt);
    expect(ctx).toMatchObject({ year: 2029, day: 1, target: 1, daysInYear: 365 });
    expect(ctx.startAt).toBe(rolloverAt);

    const results = await all<{ user_id: string; status: string; total_pushups: number; completed_days: number; best_streak: number; last_successful_day: number }>(
      db,
      'SELECT user_id, status, total_pushups, completed_days, best_streak, last_successful_day FROM challenge_results WHERE year = 2028 ORDER BY status, user_id',
    );
    const winners = results.filter((r) => r.status === 'WINNER');
    expect(winners).toHaveLength(2);
    expect(winners.map((w) => w.user_id).sort()).toEqual([w1.user.id, w2.user.id].sort());
    for (const w of winners) {
      expect(w).toMatchObject({ total_pushups: 67_161, completed_days: 366, best_streak: 366, last_successful_day: 366 });
    }
    const eliminatedResult = results.find((r) => r.user_id === loser.user.id);
    expect(eliminatedResult).toMatchObject({ status: 'ELIMINATED', total_pushups: 1, completed_days: 1 });

    // Archived results are exposed on the profile.
    const profile = await getProfileData(db, w1.user.id, { tag: 'winnerone' }, rolloverAt + 1000);
    expect(profile?.pastResults[0]).toMatchObject({ year: 2028, status: 'WINNER', totalPushups: 67_161, bestStreak: 366, completedDays: 366 });

    // Winners and eliminated accounts start 2029 fresh on day 1.
    for (const id of [w1.user.id, w2.user.id, loser.user.id]) {
      const row = await one<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [id]);
      expect(row).toMatchObject({
        challenge_year: 2029,
        challenge_status: 'ACTIVE',
        last_successful_day: 0,
        total_pushups: 0,
        streak_best: 0,
        eliminated_day: null,
      });
    }

    const challengeRows = await all<{ year: number; status: string; timezone: string }>(
      db,
      'SELECT year, status, timezone FROM challenges ORDER BY year',
    );
    expect(challengeRows).toEqual([
      { year: 2028, status: 'COMPLETED', timezone: 'Etc/GMT-1' },
      { year: 2029, status: 'ACTIVE', timezone: 'Etc/GMT-1' },
    ]);

    // The new challenge accepts training immediately for previous winners.
    await ensureChallengeState(db, rolloverAt);
    const fresh = await completeDayWithTraining(w1.user.id, rolloverAt + 1000, 1);
    expect(fresh.outcome).toBe('ACCEPTED');
    expect(fresh.progress).toMatchObject({ target: 1, completed: 1, status: 'COMPLETED' });
  }, 180_000);

  it('keeps eliminated accounts out of active training after rollover, then gives them a fresh start in the new year', async () => {
    await freshDb();
    const day1 = T(2026, 1, 1, 8);
    const user = await newUser('roller', day1);
    // Miss day 1 -> eliminated on 2 January.
    await ensureChallengeState(db, T(2026, 1, 2, 0, 0, 0));
    expect((await one<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [user.user.id]))?.challenge_status).toBe('ELIMINATED');
    await expect(startTraining(db, user.user.id, T(2026, 1, 2, 9))).rejects.toMatchObject({ code: 'ELIMINATED' });
    // Still eliminated in December, and never re-enters during the running year.
    await ensureChallengeState(db, T(2026, 12, 31, 23, 59, 59));
    await expect(startTraining(db, user.user.id, T(2026, 12, 31, 23, 59, 59, 500))).rejects.toMatchObject({ code: 'ELIMINATED' });
    // 2027 starts: the account is active again for the new challenge.
    await ensureChallengeState(db, T(2027, 1, 1, 0, 0, 0));
    const row = await one<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [user.user.id]);
    expect(row).toMatchObject({ challenge_year: 2027, challenge_status: 'ACTIVE', last_successful_day: 0 });
    const archived = await one<{ status: string; total_pushups: number }>(db, 'SELECT status, total_pushups FROM challenge_results WHERE user_id = ? AND year = 2026', [user.user.id]);
    expect(archived).toEqual({ status: 'ELIMINATED', total_pushups: 0 });
    // A user who does not open the app until mid-January misses day 1 of the new year.
    await ensureChallengeState(db, T(2027, 1, 4, 9));
    // Already rolled at New Year; being active without completing day 1 gets them eliminated at day 2's start.
    await ensureChallengeState(db, T(2027, 1, 2, 0, 0, 0));
    expect((await one<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [user.user.id]))?.challenge_status).toBe('ELIMINATED');
  });
});
