import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LockIcon } from '@/components/Icons';
import { LogoutButton } from '@/components/LogoutButton';
import { ProfileSettings } from '@/components/ProfileSettings';
import { ProfileView } from '@/components/ProfileView';
import { PushReminderSettings } from '@/components/PushReminderSettings';
import { ShieldIcon } from '@/components/Icons';
import { getDb } from '@/lib/server/db';
import { getSession } from '@/lib/server/http';
import { getProfileData } from '@/lib/server/read-models';
import { serverNow } from '@/lib/server/time';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Profile' };

export default async function ProfilePage() {
  const db = await getDb();
  const session = await getSession(db);
  if (!session) redirect('/login');

  const data = await getProfileData(db, session.user.id, { id: session.user.id }, serverNow());
  if (!data) redirect('/login');

  return (
    <>
      <ProfileView
        data={data}
        action={
          <Link href="#settings" className="btn btn-ghost btn-sm">
            Edit profile
          </Link>
        }
      />

      <div id="settings" className="wrap scroll-mt-24 pb-14">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="display-title text-[2.2rem] sm:text-[2.6rem]">Settings.</h2>
          <p className="text-[0.84rem] text-muted">Only you can see this section.</p>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-12 lg:gap-5">
          <section className="stage p-5 sm:p-6 lg:col-span-7" aria-labelledby="profile-settings-title">
            <h3 id="profile-settings-title" className="display-title text-[1.95rem]">
              Name, tag and avatar.
            </h3>
            <p className="mt-2 max-w-[56ch] text-[0.9rem] leading-relaxed text-muted">
              Changes apply to your public profile, leaderboard entry and friend search right away. Your past results
              and training history stay attached to the account.
            </p>
            <ProfileSettings
              user={{ displayName: data.user.displayName, tag: data.user.tag, avatar: data.user.avatar }}
            />
          </section>

          <div className="space-y-4 lg:col-span-5 lg:space-y-5">
            <PushReminderSettings />

            <section className="panel-flat p-5" aria-labelledby="recovery-note-title">
              <div className="flex items-start gap-3">
                <LockIcon size={19} className="mt-0.5 shrink-0 text-cobalt" />
                <div className="min-w-0">
                  <h3 id="recovery-note-title" className="font-display text-[1.35rem] font-bold uppercase leading-none tracking-[0.06em] text-chalk">
                    Recovery code
                  </h3>
                  <p className="mt-2 text-[0.86rem] leading-relaxed text-muted">
                    Your recovery code was shown once at sign-up. Only a hash is stored, so it cannot be shown again.
                    The same code restores this account on any device, as often as you need it. Keep it somewhere safe
                    and offline. A lost code cannot be reissued, but your open sessions keep working until you log out.
                  </p>
                  <p className="mt-3 text-[0.84rem] leading-relaxed text-[#c0c8d1]">
                    To restore this account on another device, open the login page on that device and enter this code.
                  </p>
                </div>
              </div>
            </section>

            <section className="panel-flat p-5" aria-labelledby="session-title">
              <div className="flex items-start gap-3">
                <ShieldIcon size={19} className="mt-0.5 shrink-0 text-cobalt" />
                <div className="min-w-0 flex-1">
                  <h3 id="session-title" className="font-display text-[1.35rem] font-bold uppercase leading-none tracking-[0.06em] text-chalk">
                    This device
                  </h3>
                  <p className="mt-2 text-[0.86rem] leading-relaxed text-muted">
                    You stay signed in on this browser for up to 180 days. Log out on shared devices. Training data lives
                    on the account, not on this device.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <LogoutButton />
                    <Link href={`/u/${data.user.tag}`} className="btn btn-quiet btn-sm">
                      View public profile
                    </Link>
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
