import { getDb } from '@/lib/server/db';
import { api, json } from '@/lib/server/http';
import { runNotificationWindow } from '@/lib/server/push';
import { serverNow } from '@/lib/server/time';

export const dynamic = 'force-dynamic';

async function run(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    if (request.headers.get('authorization') !== `Bearer ${secret}`) {
      return json({ error: { code: 'UNAUTHORIZED', message: 'Cron secret missing or wrong.' } }, 401);
    }
  } else if (process.env.NODE_ENV === 'production') {
    return json({ error: { code: 'CRON_NOT_CONFIGURED', message: 'Set CRON_SECRET before enabling the reminder cron.' } }, 503);
  }

  const db = await getDb();
  const result = await runNotificationWindow(db, serverNow());
  return json({ ok: true, ...result });
}

export const GET = api(async (request) => run(request));
export const POST = api(async (request) => run(request));
