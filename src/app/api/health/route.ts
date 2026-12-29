import { getDb } from '@/lib/server/db';
import { json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const db = await getDb();
    await db.execute('SELECT 1');
    return json({ ok: true, service: 'onemore', time: new Date().toISOString() });
  } catch {
    return json({ ok: false, service: 'onemore' }, 503);
  }
}
