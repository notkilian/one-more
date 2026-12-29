import { updateProfile } from '@/lib/server/auth';
import { getDb } from '@/lib/server/db';
import { api, assertSameOrigin, json, readJson, requestMeta, requireSession } from '@/lib/server/http';
import { serverNow } from '@/lib/server/time';

export const PATCH = api(async (request) => {
  assertSameOrigin(request);
  const db = await getDb();
  const session = await requireSession(db);
  const meta = await requestMeta(request, db);
  const body = await readJson(request);
  const now = serverNow();
  const user = await updateProfile(db, session.user.id, body, { ipHash: meta.ipHash, userAgent: meta.userAgent }, now);
  return json({ user, serverNow: now });
});
