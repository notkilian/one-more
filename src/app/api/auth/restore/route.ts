import { restoreAccount } from '@/lib/server/auth';
import { getDb } from '@/lib/server/db';
import { api, assertSameOrigin, json, readJson, requestMeta, setSessionCookie } from '@/lib/server/http';
import { serverNow } from '@/lib/server/time';

export const POST = api(async (request) => {
  assertSameOrigin(request);
  const db = await getDb();
  const meta = await requestMeta(request, db);
  const body = await readJson(request);
  const now = serverNow();
  const result = await restoreAccount(db, body, { ipHash: meta.ipHash, userAgent: meta.userAgent }, now);
  const response = json({ user: result.user, serverNow: now });
  setSessionCookie(response, request, result.session.token, result.session.expiresAt);
  return response;
});
