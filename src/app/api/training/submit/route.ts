import { submitTraining } from '@/lib/server/challenge-service';
import { getDb } from '@/lib/server/db';
import { api, assertSameOrigin, json, readJson, requestMeta, requireSession } from '@/lib/server/http';
import { serverNow } from '@/lib/server/time';

export const POST = api(async (request) => {
  assertSameOrigin(request);
  const db = await getDb();
  const session = await requireSession(db);
  const meta = await requestMeta(request, db);
  const body = await readJson(request);
  const now = serverNow();
  const result = await submitTraining(db, session.user.id, body, now, meta.ipHash);
  return json(result);
});
