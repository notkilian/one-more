import { getDb } from '@/lib/server/db';
import { api, assertSameOrigin, json, readJson, requireSession } from '@/lib/server/http';
import { removePushSubscription } from '@/lib/server/push';

export const POST = api(async (request) => {
  assertSameOrigin(request);
  const db = await getDb();
  const session = await requireSession(db);
  const body = await readJson(request);
  const result = await removePushSubscription(db, session.user.id, body);
  return json(result);
});
