import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FriendActionButton } from '@/components/FriendActionButton';
import { ProfileView } from '@/components/ProfileView';
import { Wordmark } from '@/components/Wordmark';
import { getDb } from '@/lib/server/db';
import { getSession } from '@/lib/server/http';
import { getProfileData } from '@/lib/server/read-models';
import { serverNow } from '@/lib/server/time';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ tag: string }> }): Promise<Metadata> {
  const { tag } = await params;
  const db = await getDb();
  const data = await getProfileData(db, '', { tag }, serverNow());
  if (!data) return { title: 'Player not found' };
  return {
    title: `${data.user.displayName} (@${data.user.tag})`,
    description: `${data.user.displayName} on OneMore: day ${data.challenge.day || 1} of ${data.challenge.year}, ${data.stats.completedDays} completed days and ${data.stats.totalPushups} counted push-ups.`,
  };
}

export default async function PublicProfilePage({ params }: { params: Promise<{ tag: string }> }) {
  const { tag } = await params;
  const db = await getDb();
  const session = await getSession(db);
  const viewerId = session?.user.id ?? '';
  const data = await getProfileData(db, viewerId, { tag }, serverNow());
  if (!data) notFound();

  const { user, isSelf, relationship, friendshipId } = data;

  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-ink/90 backdrop-blur-md">
        <div className="wrap flex h-[66px] items-center justify-between gap-4 md:h-[76px]">
          <Wordmark href="/" />
          {session ? (
            <Link href="/dashboard" className="btn btn-ghost btn-sm">
              Open dashboard
            </Link>
          ) : (
            <div className="flex items-center gap-1.5">
              <Link href="/login" className="btn btn-quiet btn-sm">
                Log in
              </Link>
              <Link href="/register" className="btn btn-primary btn-sm">
                Create account
              </Link>
            </div>
          )}
        </div>
      </header>

      <main id="main" className="pb-6">
        <ProfileView
          data={data}
          backLink={session ? { href: '/challenge', label: 'Back to the field' } : { href: '/', label: 'Back to OneMore' }}
          action={
            isSelf ? (
              <Link href="/profile" className="btn btn-ghost btn-sm">
                This is you · Edit profile
              </Link>
            ) : session ? (
              <FriendActionButton
                targetUserId={user.id}
                targetName={user.displayName}
                initialRelation={relationship === 'self' ? 'none' : relationship}
                initialFriendshipId={friendshipId}
              />
            ) : (
              <div className="text-left sm:text-right">
                <Link href="/login" className="btn btn-primary btn-sm">
                  Sign in to add friend
                </Link>
                <p className="mt-1.5 text-[0.78rem] text-muted">You need an account to send requests.</p>
              </div>
            )
          }
        />
      </main>
    </div>
  );
}
