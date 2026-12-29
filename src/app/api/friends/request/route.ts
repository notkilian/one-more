import { getDb } from '@/lib/server/db';
import { sendFriendRequest } from '@/lib/server/friends';
import { api, assertSameOrigin, json, readJson, requestMeta, requireSession } from '@/lib/server/http';
import { serverNow } from '@/lib/server/time';
import { friendRequestSchema, parseInput } from '@/lib/server/validation';

export const POST = api(async (request) => {
  assertSameOrigin(request);
  const db = await getDb();
  const session = await requireSession(db);
  const meta = await requestMeta(request, db);
  const input = parseInput(friendRequestSchema, await readJson(request));
  const result = await sendFriendRequest(db, session.user.id, input.userId, serverNow(), meta.ipHash);
  return json(result, result.status === 'PENDING' ? 201 : 200);
});
