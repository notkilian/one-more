import type { Metadata } from 'next';
import Link from 'next/link';
import { Avatar } from '@/components/Avatar';
import { ChallengeSortSelect } from '@/components/ChallengeSortSelect';
import { CountdownClock } from '@/components/Countdown';
import { EliminationChart } from '@/components/EliminationChart';
import { formatChallengeDate, formatNumber } from '@/lib/challenge';
import { getDb } from '@/lib/server/db';
import { getSession } from '@/lib/server/http';
import { getChallengeOverview } from '@/lib/server/read-models';
import { serverNow } from '@/lib/server/time';
import type { ChallengeFilter, ChallengeSort, ParticipantRow } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Challenge' };

const FILTERS: Array<{ key: ChallengeFilter; label: string }> = [
  { key: 'all', label: 'Everyone' },
  { key: 'active', label: 'Still in' },
  { key: 'eliminated', label: 'Eliminated' },
];

function parseFilter(value: string | string[] | undefined, canSeeFriends: boolean): ChallengeFilter {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === 'active' || raw === 'eliminated') return raw;
  if (raw === 'friends' && canSeeFriends) return 'friends';
  return 'all';
}

function parseSort(value: string | string[] | undefined): ChallengeSort {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === 'streak' || raw === 'total') return raw;
  return 'lastDay';
}

function BoardRow({ participant, rank }: { participant: ParticipantRow; rank: number }) {
  const { category } = participant;
  const dot = category === 'eliminated' ? 'bg-danger' : category === 'done' ? 'bg-turf' : 'bg-amber';
  const statusText =
    category === 'eliminated'
      ? `Eliminated${participant.eliminatedDay ? ` on day ${participant.eliminatedDay}` : ''}`
      : category === 'done'
        ? `Done ${participant.todayCompleted}/${participant.todayTarget}`
        : `Training ${participant.todayCompleted}/${participant.todayTarget}`;
  const statusClass =
    category === 'eliminated' ? 'text-[#ffaaa4]' : category === 'done' ? 'text-[#8cebb8]' : 'text-[#ffd07a]';

  return (
    <li className={`flex flex-col gap-3 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:gap-4 ${participant.isSelf ? 'bg-cobalt/[0.07]' : ''}`}>
      <div className="flex min-w-0 items-center gap-3 lg:w-[43%]">
        <span className="w-7 shrink-0 text-right font-display text-[1.35rem] font-bold leading-none tabular-nums text-muted" aria-label={`Rank ${rank}`}>
          {rank}
        </span>
        <Avatar avatar={participant.avatar} name={participant.displayName} size={44} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link href={`/u/${participant.tag}`} className="truncate text-[0.96rem] font-semibold leading-tight text-chalk hover:underline">
              {participant.displayName}
            </Link>
            {participant.isSelf ? (
              <span className="rounded-full bg-cobalt/20 px-2 py-0.5 text-[0.68rem] font-semibold uppercase tracking-[0.06em] text-[#a9bcff]">
                You
              </span>
            ) : null}
            {participant.isFriend ? (
              <span className="rounded-full border border-line px-2 py-0.5 text-[0.68rem] font-semibold uppercase tracking-[0.06em] text-muted">
                Friend
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-[0.8rem] text-muted">@{participant.tag}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 pl-10 sm:grid-cols-4 lg:flex-1 lg:grid-cols-4 lg:pl-0">
        <div className="min-w-0">
          <p className="score-label text-[0.74rem]">Today</p>
          <p className={`mt-1.5 flex items-start gap-1.5 text-[0.82rem] font-semibold leading-snug ${statusClass}`}>
            <span className={`mt-[0.34em] h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
            <span>{statusText}</span>
          </p>
        </div>
        <div>
          <p className="score-label text-[0.74rem]">Streak</p>
          <p className="mt-1.5 text-[0.86rem] font-semibold leading-none tabular-nums">
            {participant.currentStreak} <span className="font-normal text-muted">{participant.currentStreak === 1 ? 'day' : 'days'}</span>
          </p>
        </div>
        <div>
          <p className="score-label text-[0.74rem]">Last day</p>
          <p className="mt-1.5 text-[0.86rem] font-semibold leading-none tabular-nums">
            {participant.lastSuccessfulDay > 0 ? participant.lastSuccessfulDay : '—'}
          </p>
        </div>
        <div>
          <p className="score-label text-[0.74rem]">Total</p>
          <p className="mt-1.5 text-[0.86rem] font-semibold leading-none tabular-nums">{formatNumber(participant.totalPushups)}</p>
        </div>
      </div>
    </li>
  );
}

export default async function ChallengePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const db = await getDb();
  const session = await getSession(db);
  const params = await searchParams;
  const now = serverNow();
  const filter = parseFilter(params.filter, Boolean(session));
  const sort = parseSort(params.sort);
  const data = await getChallengeOverview(db, session?.user.id ?? '', filter, sort, now);
  const { challenge, stats, participants, eliminatedDistribution } = data;

  const filters = session ? [...FILTERS, { key: 'friends' as const, label: 'Friends' }] : FILTERS;
  const sortQuery = sort === 'lastDay' ? '' : `&sort=${sort}`;
  const totalEliminated = eliminatedDistribution.reduce((sum, entry) => sum + entry.count, 0);
  const peak = eliminatedDistribution.reduce((best, entry) => (entry.count > best.count ? entry : best), { day: 1, count: 0 });

  const emptyCopy =
    filter === 'friends'
      ? 'No friends in this view yet. Add friends to compare your circle here.'
      : filter === 'eliminated'
        ? 'No one has been eliminated. Everyone is still standing.'
        : filter === 'active'
          ? 'No active players right now.'
          : 'No one has registered for this challenge yet.';

  return (
    <div className="wrap pt-6 md:pt-9">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-[0.86rem] text-muted">
            {challenge.phase === 'UPCOMING'
              ? `Challenge ${challenge.year} starts January 1`
              : `${formatChallengeDate(now)} · Day ${challenge.day} of ${challenge.daysInYear}`}
          </p>
          <h1 className="display-title mt-1 text-[clamp(2.4rem,5.2vw,3.5rem)]">The field.</h1>
          <p className="mt-2 max-w-[58ch] text-[0.98rem] leading-relaxed text-muted">
            Everyone registered for {challenge.year}. Active players rank ahead of eliminated players. Accounts that
            missed a deadline stay listed with the day they dropped out.
          </p>
        </div>
        {challenge.phase === 'ACTIVE' ? (
          <div className="panel-flat px-5 py-4">
            <p className="score-label text-[0.84rem]">Day {challenge.day} deadline</p>
            <CountdownClock
              deadlineAt={challenge.deadlineAt}
              initialServerNow={data.serverNow}
              className="mt-2 text-[2.35rem]"
              tone="amber"
            />
            <p className="mt-1.5 text-[0.78rem] text-muted">Closes at 00:00 UTC+01:00</p>
          </div>
        ) : (
          <div className="panel-flat px-5 py-4">
            <p className="score-label text-[0.84rem]">{challenge.phase === 'UPCOMING' ? 'First deadline' : 'Season complete'}</p>
            <p className="mt-2 font-display text-[2rem] font-extrabold leading-none text-chalk">
              {challenge.phase === 'UPCOMING' ? 'Jan 1, 00:00' : `Dec 31, ${challenge.year}`}
            </p>
            <p className="mt-1.5 text-[0.78rem] text-muted">
              {challenge.phase === 'UPCOMING' ? 'UTC+01:00 · 1 push-up due' : 'Final results are in'}
            </p>
          </div>
        )}
      </div>

      <div className="stat-rail stat-rail-6 mt-6" aria-label={`Challenge ${challenge.year} statistics`}>
        <div className="stat-cell">
          <p className="stat-label">Registered</p>
          <p className="stat-value text-chalk">{formatNumber(stats.registeredPlayers)}</p>
          <p className="stat-note">Accounts in {challenge.year}</p>
        </div>
        <div className="stat-cell">
          <p className="stat-label">Still standing</p>
          <p className="stat-value text-turf">{formatNumber(stats.activePlayers)}</p>
          <p className="stat-note">{stats.stillTrainingToday} still training today</p>
        </div>
        <div className="stat-cell">
          <p className="stat-label">Eliminated</p>
          <p className="stat-value text-[#ff8b84]">{formatNumber(stats.eliminatedPlayers)}</p>
          <p className="stat-note">Missed a deadline</p>
        </div>
        <div className="stat-cell">
          <p className="stat-label">Completed days</p>
          <p className="stat-value text-chalk">{formatNumber(stats.totalSuccessfulDays)}</p>
          <p className="stat-note">{stats.completedToday} finished today</p>
        </div>
        <div className="stat-cell">
          <p className="stat-label">Longest active streak</p>
          <p className="stat-value text-amber">
            {formatNumber(stats.longestActiveStreak)}
            <span className="ml-1.5 text-[0.42em] font-semibold text-muted">{stats.longestActiveStreak === 1 ? 'day' : 'days'}</span>
          </p>
          <p className="stat-note">Current run, active players</p>
        </div>
        <div className="stat-cell">
          <p className="stat-label">Total push-ups</p>
          <p className="stat-value text-chalk">{formatNumber(stats.totalPushups)}</p>
          <p className="stat-note">Counted by camera</p>
        </div>
      </div>

      <section className="stage mt-4 p-5 sm:p-6 lg:mt-5" aria-labelledby="dropout-title">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="dropout-title" className="display-title text-[2rem] sm:text-[2.35rem]">
              When players drop out.
            </h2>
            <p className="mt-2 max-w-[58ch] text-[0.9rem] leading-relaxed text-muted">
              Eliminations per challenge day in {challenge.year}. Each bar is one day; its height is the number of
              accounts that missed that deadline. The amber line marks today.
            </p>
          </div>
          <div className="flex gap-7 sm:gap-10">
            <div>
              <p className="score-label text-[0.8rem]">Total out</p>
              <p className="mt-2 font-display text-[2.1rem] font-extrabold leading-none tabular-nums text-chalk">{totalEliminated}</p>
            </div>
            <div>
              <p className="score-label text-[0.8rem]">Hardest day</p>
              <p className="mt-2 font-display text-[2.1rem] font-extrabold leading-none text-chalk">
                {peak.count > 0 ? (
                  <>
                    Day {peak.day}
                    <span className="ml-2 text-[0.55em] font-semibold text-[#ff8b84]">{peak.count} out</span>
                  </>
                ) : (
                  '—'
                )}
              </p>
            </div>
          </div>
        </div>
        <div className="mt-5 overflow-x-auto pb-1">
          <div className="min-w-[640px]">
            <EliminationChart
              distribution={eliminatedDistribution}
              daysInYear={challenge.daysInYear}
              currentDay={challenge.phase === 'UPCOMING' ? 0 : challenge.day}
              year={challenge.year}
            />
          </div>
        </div>
        <p className="mt-1.5 text-[0.78rem] text-muted md:hidden">Swipe the chart sideways to see the full year.</p>
      </section>

      <section className="mt-7 lg:mt-9" aria-labelledby="board-title">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="board-title" className="display-title text-[2rem] sm:text-[2.35rem]">
              Leaderboard.
            </h2>
            <p className="mt-1.5 text-[0.9rem] text-muted">
              Showing {participants.length} {participants.length === 1 ? 'player' : 'players'}
              {filter === 'friends' ? ' from your friends' : filter === 'all' ? '' : filter === 'active' ? ' still in the running' : ' already eliminated'}.
            </p>
          </div>
          <ChallengeSortSelect value={sort} />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Filter players" className="grid w-full grid-cols-2 gap-1 rounded-3xl border border-line bg-panel p-1.5 sm:flex sm:w-fit sm:flex-wrap sm:rounded-full">
            {filters.map((item) => {
              const active = filter === item.key;
              const href = `/challenge?filter=${item.key}${sortQuery}`;
              return (
                <Link
                  key={item.key}
                  href={href}
                  scroll={false}
                  aria-current={active ? 'page' : undefined}
                  className={`rounded-full px-4 py-2 text-center text-[0.85rem] font-semibold leading-none transition-colors ${
                    active ? 'bg-chalk text-[#0b0e13]' : 'text-muted hover:text-chalk'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        {participants.length === 0 ? (
          <div className="stage mt-4 py-12 text-center">
            <h3 className="display-title text-[2.1rem]">{emptyCopy}</h3>
            <p className="mx-auto mt-3 max-w-[44ch] text-[0.92rem] leading-relaxed text-muted">
              {filter === 'friends'
                ? 'Open Friends to search for players by @tag.'
                : filter === 'all' && !session
                  ? 'Register before January 1 to start on day 1 with 1 push-up.'
                  : 'Try another filter or come back after the next deadline.'}
            </p>
            {filter === 'friends' ? (
              <Link href="/friends" className="btn btn-primary mt-5">
                Go to Friends
              </Link>
            ) : filter === 'all' && !session && challenge.phase === 'UPCOMING' ? (
              <Link href="/register" className="btn btn-primary mt-5">
                Create account
              </Link>
            ) : filter !== 'all' ? (
              <Link href={`/challenge${sortQuery ? `?${sortQuery.slice(1)}` : ''}`} className="btn btn-ghost mt-5">
                Show everyone
              </Link>
            ) : null}
          </div>
        ) : (
          <>
            <div className="mt-3 hidden items-center gap-4 px-5 pb-2 lg:flex" aria-hidden="true">
              <div className="flex w-[43%] items-center gap-3 pl-10">
                <span className="score-label text-[0.74rem]">Player</span>
              </div>
              <div className="grid flex-1 grid-cols-4 gap-3">
                <span className="score-label text-[0.74rem]">Today</span>
                <span className="score-label text-[0.74rem]">Streak</span>
                <span className="score-label text-[0.74rem]">Last day</span>
                <span className="score-label text-[0.74rem]">Total</span>
              </div>
            </div>
            <ul className="panel-flat mt-2 divide-y divide-line overflow-hidden lg:mt-0">
              {participants.map((participant, index) => (
                <BoardRow key={participant.id} participant={participant} rank={index + 1} />
              ))}
            </ul>
            <p className="mt-3 px-1 text-[0.8rem] leading-relaxed text-muted">
              Rank is the position inside this filtered list. Active players always rank ahead of eliminated players,
              whatever the sort. Target for day {challenge.day || 1}: {formatNumber(challenge.phase === 'UPCOMING' ? 1 : challenge.target)} push-ups.
            </p>
          </>
        )}
      </section>
    </div>
  );
}
