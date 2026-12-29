import { getDb } from '@/lib/server/db';
import { getVapidPublicKey } from '@/lib/server/push';
import { api, json, requireSession } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const GET = api(async () => {
  const db = await getDb();
  await requireSession(db);
  const publicKey = await getVapidPublicKey(db);
  return json({ publicKey, enabled: true });
});
