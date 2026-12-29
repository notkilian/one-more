import { getDb } from '@/lib/server/db';
import { api, assertSameOrigin, json, readJson, requireSession } from '@/lib/server/http';
import { savePushSubscription } from '@/lib/server/push';
import { serverNow } from '@/lib/server/time';

export const POST = api(async (request) => {
  assertSameOrigin(request);
  const db = await getDb();
  const session = await requireSession(db);
  const body = await readJson(request);
  const result = await savePushSubscription(db, session.user.id, body, request.headers.get('user-agent') ?? '', serverNow());
  return json(result);
});
