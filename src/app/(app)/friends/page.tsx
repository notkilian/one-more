import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Avatar } from '@/components/Avatar';
import { FriendRequestButtons, RemoveFriendButton } from '@/components/FriendActions';
import { FriendSearch } from '@/components/FriendSearch';
import { LockIcon, FriendsIcon } from '@/components/Icons';
import { formatChallengeDate, formatNumber } from '@/lib/challenge';
import { getDb } from '@/lib/server/db';
import { getSession } from '@/lib/server/http';
import { getFriendsPageData } from '@/lib/server/read-models';
import { serverNow } from '@/lib/server/time';
import type { FriendCategory, FriendSummary } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Friends' };

const GROUPS: Array<{ key: FriendCategory; title: string; note: string; dot: string }> = [
  { key: 'training', title: 'Still training today', note: 'Active, target not finished yet.', dot: 'bg-amber' },
  { key: 'done', title: 'Survived today', note: 'Target complete before the deadline.', dot: 'bg-turf' },
  { key: 'eliminated', title: 'Out of the running', note: 'Missed a deadline. No re-entry.', dot: 'bg-danger' },
];

function FriendRow({ friend }: { friend: FriendSummary }) {
  const pct = friend.todayTarget > 0 ? Math.min(100, Math.round((friend.todayCompleted / friend.todayTarget) * 100)) : 0;
  return (
    <li className="relative flex flex-col gap-4 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:gap-5">
      <Link href={`/u/${friend.tag}`} className="group flex min-w-0 items-center gap-3.5 pr-11 lg:min-w-[190px] lg:flex-1 lg:pr-0">
        <Avatar avatar={friend.avatar} name={friend.displayName} size={46} />
        <span className="min-w-0">
          <span className="block truncate text-[0.96rem] font-semibold leading-tight text-chalk group-hover:underline">
            {friend.displayName}
          </span>
          <span className="mt-0.5 block truncate text-[0.82rem] text-muted">@{friend.tag}</span>
        </span>
      </Link>

      <div className="grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-4 lg:min-w-[390px] lg:flex-1">
        <div className="min-w-0">
          <p className="score-label text-[0.78rem]">Today</p>
          {friend.category === 'eliminated' ? (
            <p className="mt-1.5 text-[0.84rem] font-medium leading-tight text-[#ffaaa4]">
              Out on day {friend.eliminatedDay ?? friend.lastSuccessfulDay + 1}
            </p>
          ) : (
            <>
              <p className="mt-1.5 text-[0.88rem] font-semibold leading-none tabular-nums">
                {friend.todayCompleted} <span className="font-normal text-muted">/ {friend.todayTarget}</span>
              </p>
              <div className="mt-2 progress-track h-1.5">
                <div className={`progress-fill h-full ${friend.category === 'done' ? 'is-good' : ''}`} style={{ width: `${pct}%` }} />
              </div>
            </>
          )}
        </div>
        <div>
          <p className="score-label text-[0.78rem]">Streak</p>
          <p className="mt-1.5 text-[0.88rem] font-semibold leading-none tabular-nums">
            {friend.currentStreak} <span className="font-normal text-muted">{friend.currentStreak === 1 ? 'day' : 'days'}</span>
          </p>
        </div>
        <div>
          <p className="score-label text-[0.78rem]">Last day</p>
          <p className="mt-1.5 text-[0.88rem] font-semibold leading-none tabular-nums">
            {friend.lastSuccessfulDay > 0 ? friend.lastSuccessfulDay : '—'}
          </p>
        </div>
        <div>
          <p className="score-label text-[0.78rem]">Total</p>
          <p className="mt-1.5 text-[0.88rem] font-semibold leading-none tabular-nums">{formatNumber(friend.totalPushups)}</p>
        </div>
      </div>

      <RemoveFriendButton
        friendshipId={friend.friendshipId ?? ''}
        tag={friend.tag}
        className="absolute right-3 top-3.5 lg:static lg:right-auto lg:top-auto"
      />
    </li>
  );
}

export default async function FriendsPage() {
  const db = await getDb();
  const session = await getSession(db);
  if (!session) redirect('/login');

  const now = serverNow();
  const data = await getFriendsPageData(db, session.user.id, now);
  const { friends, incoming, outgoing, counts } = data;

  return (
    <div className="wrap pt-6 md:pt-9">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[0.86rem] text-muted">Your circle</p>
          <h1 className="display-title mt-1 text-[clamp(2.4rem,5.2vw,3.5rem)]">Friends.</h1>
          <p className="mt-2 max-w-[52ch] text-[0.98rem] leading-relaxed text-muted">
            The people who keep you honest. See who is still training today, who survived, and who is already out.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a href="#add-friend" className="btn btn-ghost btn-sm md:hidden">
            Add friend
          </a>
          <p className="hidden rounded-full border border-line px-3.5 py-2 text-[0.84rem] text-muted md:block">
            {formatChallengeDate(now)} · Day {data.challenge.day}
          </p>
        </div>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-12 lg:gap-5">
        <div className="space-y-4 lg:col-span-8 lg:space-y-5">
          <div className="stat-rail stat-rail-3" aria-label="Friend comparison">
            <div className="stat-cell">
              <p className="stat-label">Still training</p>
              <p className="stat-value text-amber">{counts.training}</p>
              <p className="stat-note">Not done with today yet</p>
            </div>
            <div className="stat-cell">
              <p className="stat-label">Done today</p>
              <p className="stat-value text-turf">{counts.done}</p>
              <p className="stat-note">Survived day {data.challenge.day}</p>
            </div>
            <div className="stat-cell">
              <p className="stat-label">Eliminated</p>
              <p className="stat-value text-[#ff8b84]">{counts.eliminated}</p>
              <p className="stat-note">Out of this year&apos;s race</p>
            </div>
          </div>

          {incoming.length > 0 ? (
            <section className="stage p-5 sm:p-6" aria-labelledby="incoming-title">
              <div className="flex items-baseline justify-between gap-3">
                <h2 id="incoming-title" className="display-title text-[2rem]">
                  Requests for you
                </h2>
                <span className="font-display text-[1.05rem] font-semibold uppercase tracking-[0.09em] text-amber">
                  {incoming.length} waiting
                </span>
              </div>
              <ul className="mt-4 divide-y divide-line">
                {incoming.map((request) => (
                  <li key={request.id} className="flex items-center gap-3 py-3.5 first:pt-0 last:pb-0">
                    <Link href={`/u/${request.user.tag}`} className="flex min-w-0 flex-1 items-center gap-3">
                      <Avatar avatar={request.user.avatar} name={request.user.displayName} size={42} />
                      <span className="min-w-0">
                        <span className="block truncate text-[0.94rem] font-semibold leading-tight hover:underline">
                          {request.user.displayName}
                        </span>
                        <span className="block truncate text-[0.8rem] text-muted">
                          @{request.user.tag} wants to be friends
                        </span>
                      </span>
                    </Link>
                    <FriendRequestButtons friendshipId={request.id} direction="incoming" />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {outgoing.length > 0 ? (
            <section className="panel-flat p-5 sm:p-6" aria-labelledby="outgoing-title">
              <h2 id="outgoing-title" className="font-display text-[1.05rem] font-semibold uppercase tracking-[0.1em] text-muted">
                Waiting for an answer
              </h2>
              <ul className="mt-3 divide-y divide-line">
                {outgoing.map((request) => (
                  <li key={request.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <Avatar avatar={request.user.avatar} name={request.user.displayName} size={38} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[0.92rem] font-semibold leading-tight">{request.user.displayName}</p>
                      <p className="truncate text-[0.8rem] text-muted">@{request.user.tag}</p>
                    </div>
                    <FriendRequestButtons friendshipId={request.id} direction="outgoing" />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {friends.length === 0 ? (
            <div className="stage py-12 text-center sm:py-16">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-ink text-cobalt">
                <FriendsIcon size={26} />
              </span>
              <h2 className="display-title mt-5 text-[2.4rem]">Your circle is empty.</h2>
              <p className="mx-auto mt-3 max-w-[40ch] text-[0.95rem] leading-relaxed text-muted">
                Search for a friend&apos;s @tag in the panel {incoming.length > 0 ? 'or accept a request above' : 'to add your first rival'}. Friends
                appear here with their live training status every day.
              </p>
              <p className="mt-5 text-[0.86rem] text-muted">
                Your tag to share: <span className="select-all font-semibold text-chalk">@{session.user.tag}</span>
              </p>
            </div>
          ) : (
            GROUPS.filter((group) => friends.some((friend) => friend.category === group.key)).map((group) => {
              const list = friends.filter((friend) => friend.category === group.key);
              return (
                <section key={group.key} aria-labelledby={`group-${group.key}`}>
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 px-1">
                    <div className="flex items-center gap-2.5">
                      <span className={`h-2 w-2 rounded-full ${group.dot}`} aria-hidden="true" />
                      <h2 id={`group-${group.key}`} className="font-display text-[1.45rem] font-bold uppercase leading-none tracking-[0.05em] text-chalk">
                        {group.title}
                      </h2>
                      <span className="font-display text-[1.05rem] font-semibold text-muted">{list.length}</span>
                    </div>
                    <p className="text-[0.8rem] text-muted">{group.note}</p>
                  </div>
                  <ul className="panel-flat divide-y divide-line overflow-hidden">
                    {list.map((friend) => (
                      <FriendRow key={friend.id} friend={friend} />
                    ))}
                  </ul>
                </section>
              );
            })
          )}
        </div>

        <aside className="space-y-4 lg:col-span-4">
          <section id="add-friend" className="stage scroll-mt-24 p-5 sm:p-6" aria-labelledby="add-friend-title">
            <h2 id="add-friend-title" className="display-title text-[2.2rem]">
              Add a friend.
            </h2>
            <p className="mt-2 text-[0.9rem] leading-relaxed text-muted">
              Search by @tag and send a request. They need to accept before either of you sees the other in Friends.
            </p>
            <div className="mt-5">
              <FriendSearch />
            </div>
          </section>

          <section className="panel-flat p-5">
            <div className="flex items-start gap-3">
              <LockIcon size={19} className="mt-0.5 shrink-0 text-cobalt" />
              <div>
                <h2 className="font-display text-[1.05rem] font-semibold uppercase tracking-[0.09em] text-chalk">What friends see</h2>
                <p className="mt-2 text-[0.86rem] leading-relaxed text-muted">
                  Your daily target, today&apos;s progress, current streak, last completed day and total push-ups. Your
                  camera feed is never stored or shared with anyone.
                </p>
              </div>
            </div>
            <div className="mt-4 border-t border-line pt-4 text-[0.86rem] text-muted">
              Your tag: <span className="select-all font-semibold text-chalk">@{session.user.tag}</span>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
