import { redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { PendingSync } from '@/components/PendingSync';
import { getDb, one } from '@/lib/server/db';
import { getSession } from '@/lib/server/http';
import { toUserDTO } from '@/lib/server/rows';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const db = await getDb();
  const session = await getSession(db);
  if (!session) redirect('/login');

  const user = toUserDTO(session.user);
  const pending = await one<{ count: number }>(
    db,
    `SELECT COUNT(*) AS count FROM friendships WHERE friend_id = ? AND status = 'PENDING'`,
    [user.id],
  );

  return (
    <AppShell user={user} pendingFriendRequests={pending?.count ?? 0}>
      <PendingSync userId={user.id} />
      {children}
    </AppShell>
  );
}
