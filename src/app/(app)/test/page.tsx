import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { TestArena } from '@/components/TestArena';
import { getDb } from '@/lib/server/db';
import { getSession } from '@/lib/server/http';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Test area' };

export default async function TestPage() {
  const db = await getDb();
  const session = await getSession(db);
  if (!session) redirect('/login');

  // Available to every signed-in account, including eliminated and finished
  // ones. The test area never submits challenge data to the server.
  return <TestArena calibrated={session.user.calibrated_at != null} />;
}
