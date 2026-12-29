import { startTraining } from '@/lib/server/challenge-service';
import { getDb } from '@/lib/server/db';
import { api, assertSameOrigin, json, requestMeta, requireSession } from '@/lib/server/http';
import { serverNow } from '@/lib/server/time';

export const POST = api(async (request) => {
  assertSameOrigin(request);
  const db = await getDb();
  const session = await requireSession(db);
  const meta = await requestMeta(request, db);
  const now = serverNow();
  const result = await startTraining(db, session.user.id, now, meta.ipHash);
  return json(result, 201);
});
