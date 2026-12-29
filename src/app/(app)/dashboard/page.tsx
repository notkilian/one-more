import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { DashboardHero } from '@/components/DashboardHero';
import { EliminatedStage } from '@/components/EliminatedStage';
import { getDb } from '@/lib/server/db';
import { getSession } from '@/lib/server/http';
import { getDashboardData } from '@/lib/server/read-models';
import { serverNow } from '@/lib/server/time';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Home' };

export default async function DashboardPage() {
  const db = await getDb();
  const session = await getSession(db);
  if (!session) redirect('/login');

  const data = await getDashboardData(db, session.user.id, serverNow());
  return data.user.status === 'ELIMINATED' ? <EliminatedStage data={data} /> : <DashboardHero data={data} />;
}
