import { getDb } from '@/lib/server/db';
import { searchUsers } from '@/lib/server/friends';
import { api, json, requireSession } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const GET = api(async (request) => {
  const db = await getDb();
  const session = await requireSession(db);
  const q = request.nextUrl.searchParams.get('q') ?? '';
  const results = await searchUsers(db, session.user.id, q.slice(0, 40));
  return json({ results });
});
