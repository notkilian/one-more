import { markCalibrated } from '@/lib/server/auth';
import { getDb } from '@/lib/server/db';
import { api, assertSameOrigin, json, requireSession } from '@/lib/server/http';
import { serverNow } from '@/lib/server/time';

export const POST = api(async (request) => {
  assertSameOrigin(request);
  const db = await getDb();
  const session = await requireSession(db);
  const now = serverNow();
  const user = await markCalibrated(db, session.user.id, now);
  return json({ user, serverNow: now });
});
