import { getDb } from '@/lib/server/db';
import { respondFriendRequest } from '@/lib/server/friends';
import { api, assertSameOrigin, json, readJson, requestMeta, requireSession } from '@/lib/server/http';
import { serverNow } from '@/lib/server/time';
import { friendRespondSchema, parseInput } from '@/lib/server/validation';

export const POST = api(async (request) => {
  assertSameOrigin(request);
  const db = await getDb();
  const session = await requireSession(db);
  const meta = await requestMeta(request, db);
  const input = parseInput(friendRespondSchema, await readJson(request));
  const result = await respondFriendRequest(db, session.user.id, input.friendshipId, input.action, serverNow(), meta.ipHash);
  return json(result);
});
