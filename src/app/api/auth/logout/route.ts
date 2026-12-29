import { revokeSession } from '@/lib/server/auth';
import { getDb } from '@/lib/server/db';
import { api, assertSameOrigin, clearSessionCookie, getSession, json } from '@/lib/server/http';

export const POST = api(async (request) => {
  assertSameOrigin(request);
  const db = await getDb();
  const current = await getSession(db);
  if (current) await revokeSession(db, current.token);
  const response = json({ ok: true });
  clearSessionCookie(response, request);
  return response;
});
