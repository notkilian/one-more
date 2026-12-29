import type { ReactNode } from 'react';
import Link from 'next/link';
import { Avatar } from '@/components/Avatar';
import { CountdownClock } from '@/components/Countdown';
import { ProfileCalendar } from '@/components/ProfileCalendar';
import { ProgressChart } from '@/components/ProgressChart';
import { StatusPill } from '@/components/StatusPill';
import { formatChallengeDate, formatNumber } from '@/lib/challenge';
import type { ProfileData } from '@/lib/types';

const LEGEND = [
  { label: 'Completed', className: 'bg-turf' },
  { label: 'Missed', className: 'bg-[#ff5b52]/45' },
  { label: 'Today, open', className: 'bg-amber/20 ring-1 ring-inset ring-amber' },
  { label: 'Upcoming', className: 'bg-[#1b232c]' },
];

export function ProfileView({
  data,
  action,
  backLink,
}: {
  data: ProfileData;
  action?: ReactNode;
  backLink?: { href: string; label: string };
}) {
  const { user, challenge, stats, today, calendar, chart, pastResults, isSelf } = data;
  const eliminatedOn = user.status === 'ELIMINATED' ? (user.eliminatedDay ?? 1) : null;
  const firstName = user.displayName.split(' ')[0] || user.displayName;
  const owner = isSelf ? 'You' : firstName;
  const ownerPossessive = isSelf ? 'your' : `${firstName}'s`;
  const dueDays = stats.closedDays + (today?.status === 'COMPLETED' ? 1 : 0);
  const successRate = stats.successRate === null ? '—' : `${Math.round(stats.successRate * 100)}%`;
  const actualTotal = chart.actual[Math.max(0, Math.min(chart.actual.length, chart.lastActiveDay)) - 1] ?? 0;
  const hasEliminatedDays = calendar.some((entry) => entry.status === 'eliminated');
  const futureCopy =
    challenge.phase === 'UPCOMING' || challenge.day === 0
      ? 'The challenge starts January 1 at 00:00 UTC+01:00 with 1 push-up.'
      : `Today is day ${challenge.day} of ${challenge.daysInYear}. Target: ${formatNumber(challenge.target)} push-ups.`;

  const legend = hasEliminatedDays
    ? [...LEGEND.slice(0, 2), { label: 'Lost after elimination', className: 'bg-[#3c1b1e] ring-1 ring-inset ring-[#5a2a2e]' }, ...LEGEND.slice(2)]
    : LEGEND;

  return (
    <div className="wrap pt-6 pb-8 md:pt-9">
      {backLink ? (
        <Link href={backLink.href} className="mb-5 inline-flex items-center gap-1.5 text-[0.86rem] font-medium text-muted transition-colors hover:text-chalk">
          <span aria-hidden="true">←</span> {backLink.label}
        </Link>
      ) : null}

      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-4 sm:gap-5">
          <Avatar avatar={user.avatar} name={user.displayName} size={86} className="shrink-0" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className="display-title text-[clamp(2.3rem,5vw,3.4rem)] break-words">{user.displayName}</h1>
              <StatusPill status={user.status} />
            </div>
            <p className="mt-2.5 text-[0.92rem] leading-relaxed text-muted">
              <span className="font-semibold text-chalk">@{user.tag}</span> · Joined {formatChallengeDate(user.createdAt)}
              {' · '}
              {challenge.day >= 1 ? `Day ${challenge.day} of ${challenge.daysInYear}` : 'Starts January 1'}
            </p>
          </div>
        </div>
        {action ? <div className="shrink-0 sm:pt-2">{action}</div> : null}
      </div>

      {user.status === 'WINNER' ? (
        <div className="panel-flat mt-6 border-amber/35 bg-amber/[0.06] p-5 sm:p-6">
          <p className="score-label text-amber">Winner · {challenge.year}</p>
          <p className="mt-2.5 max-w-[62ch] text-[1.02rem] leading-relaxed text-chalk">
            {owner} completed all {challenge.daysInYear} days and {formatNumber(stats.totalPushups)} push-ups without
            missing a deadline.
          </p>
        </div>
      ) : eliminatedOn !== null ? (
        <div className="panel-flat mt-6 border-danger/30 p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="score-label text-[#ff9a94]">Eliminated on day {eliminatedOn}</p>
              <p className="mt-2.5 max-w-[56ch] text-[1.02rem] leading-relaxed text-chalk">
                {isSelf ? 'Your' : `${firstName}'s`} run ended on day {eliminatedOn}. Last completed day:{' '}
                <span className="font-semibold">{user.lastSuccessfulDay || 'none'}</span>. Total:{' '}
                <span className="font-semibold">{formatNumber(stats.totalPushups)}</span> push-ups.
              </p>
              <p className="mt-2 max-w-[60ch] text-[0.9rem] leading-relaxed text-muted">
                {isSelf
                  ? 'You can still watch the field and keep your statistics, but this account cannot submit more repetitions this year.'
                  : `${firstName} can still watch the challenge, but this account cannot submit more repetitions this year.`}
              </p>
            </div>
            <div className="shrink-0 rounded-2xl border border-line bg-ink/50 px-4 py-3.5">
              <p className="score-label text-[0.78rem]">Today for the field</p>
              <p className="mt-1.5 text-[0.9rem] font-semibold text-chalk">
                Day {challenge.day || 1}: {formatNumber(challenge.phase === 'UPCOMING' ? 1 : challenge.target)} push-ups
              </p>
              <p className="mt-1 text-[0.8rem] text-muted">Today&apos;s progress: 0 / {formatNumber(challenge.phase === 'UPCOMING' ? 1 : challenge.target)}</p>
            </div>
          </div>
        </div>
      ) : today ? (
        <div className="panel-flat mt-6 p-5 sm:p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 flex-1">
              <p className="score-label">
                Day {challenge.day} · {today.status === 'COMPLETED' ? 'Day completed' : 'Today'}
              </p>
              <p className="mt-2.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <span className="font-display text-[3rem] font-extrabold leading-[0.85] tabular-nums text-chalk sm:text-[3.4rem]">
                  {today.completed}
                  <span className="text-[0.5em] font-bold text-muted"> / {today.target}</span>
                </span>
                <span className="text-[0.92rem] text-muted">push-ups</span>
              </p>
              <div className="mt-4 max-w-[460px]">
                <div className="progress-track h-2">
                  <div
                    className={`progress-fill h-full ${today.status === 'COMPLETED' ? 'is-good' : ''}`}
                    style={{ width: `${Math.min(100, Math.round((today.completed / Math.max(1, today.target)) * 100))}%` }}
                  />
                </div>
              </div>
              <p className="mt-3 max-w-[58ch] text-[0.9rem] leading-relaxed text-muted">
                {today.status === 'COMPLETED'
                  ? `${owner === 'You' ? 'Target complete' : `${firstName} finished today's target`}. Next target: ${
                      challenge.nextTarget ?? challenge.target
                    } push-ups when the next challenge day starts.`
                  : `${today.remaining} ${today.remaining === 1 ? 'push-up' : 'push-ups'} remaining before 00:00 UTC+01:00.`}
              </p>
            </div>
            <div className="shrink-0 rounded-2xl border border-line bg-ink/50 px-5 py-4">
              <p className="score-label text-[0.8rem]">{today.status === 'COMPLETED' ? 'Next deadline in' : 'Time remaining today'}</p>
              <CountdownClock
                deadlineAt={challenge.deadlineAt}
                initialServerNow={data.serverNow}
                tone={today.status === 'COMPLETED' ? 'chalk' : 'amber'}
                className="mt-2 text-[2.5rem]"
              />
              <p className="mt-1.5 text-[0.78rem] text-muted">Closes at 00:00 UTC+01:00</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="panel-flat mt-6 p-5 sm:p-6">
          <p className="score-label">Day 1 target</p>
          <p className="mt-2.5 font-display text-[2.4rem] font-extrabold leading-none text-chalk">1 push-up</p>
          <p className="mt-2 max-w-[56ch] text-[0.92rem] leading-relaxed text-muted">{futureCopy}</p>
        </div>
      )}

      <div className="stat-rail stat-rail-6 mt-4 lg:mt-5" aria-label="Year statistics">
        <div className="stat-cell">
          <p className="stat-label">Completed days</p>
          <p className="stat-value text-turf">{stats.completedDays}</p>
          <p className="stat-note">of {challenge.daysInYear} challenge days</p>
        </div>
        <div className="stat-cell">
          <p className="stat-label">Total push-ups</p>
          <p className="stat-value text-chalk">{formatNumber(stats.totalPushups)}</p>
          <p className="stat-note">Avg {formatNumber(stats.avgPerDay)} per completed day</p>
        </div>
        <div className="stat-cell">
          <p className="stat-label">Current streak</p>
          <p className="stat-value text-amber">
            {stats.currentStreak}
            <span className="ml-1.5 text-[0.42em] font-semibold text-muted">{stats.currentStreak === 1 ? 'day' : 'days'}</span>
          </p>
          <p className="stat-note">Consecutive days, right now</p>
        </div>
        <div className="stat-cell">
          <p className="stat-label">Longest streak</p>
          <p className="stat-value text-chalk">
            {stats.bestStreak}
            <span className="ml-1.5 text-[0.42em] font-semibold text-muted">{stats.bestStreak === 1 ? 'day' : 'days'}</span>
          </p>
          <p className="stat-note">Best run this year</p>
        </div>
        <div className="stat-cell">
          <p className="stat-label">Missed days</p>
          <p className={`stat-value ${stats.missedDays > 0 ? 'text-[#ff8b84]' : 'text-chalk'}`}>{stats.missedDays}</p>
          <p className="stat-note">Closed days without the target</p>
        </div>
        <div className="stat-cell">
          <p className="stat-label">Success rate</p>
          <p className="stat-value text-chalk">{successRate}</p>
          <p className="stat-note">{dueDays > 0 ? `of ${dueDays} due ${dueDays === 1 ? 'deadline' : 'deadlines'}` : 'No deadline due yet'}</p>
        </div>
      </div>

      <section className="stage mt-4 lg:mt-5" aria-labelledby="calendar-title">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="calendar-title" className="display-title text-[2rem] sm:text-[2.35rem]">
              {isSelf ? 'Your year, day by day.' : `${firstName}'s year, day by day.`}
            </h2>
            <p className="mt-2 max-w-[62ch] text-[0.9rem] leading-relaxed text-muted">
              Every square is one challenge day in {challenge.year}. Each month shows how many of its days are complete.
              Hover, tap or use the arrow keys to inspect a day&apos;s numbers.
            </p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-[0.79rem] text-muted" aria-label="Calendar legend">
          {legend.map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1.5">
              <span className={`h-3 w-3 rounded-[3px] ${item.className}`} aria-hidden="true" />
              {item.label}
            </span>
          ))}
        </div>
        <div className="mt-5">
          <ProfileCalendar calendar={calendar} year={challenge.year} />
        </div>
      </section>

      <section className="stage mt-4 lg:mt-5" aria-labelledby="chart-title">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="chart-title" className="display-title text-[2rem] sm:text-[2.35rem]">
              Plan vs. what happened.
            </h2>
            <p className="mt-2 max-w-[64ch] text-[0.9rem] leading-relaxed text-muted">
              The dashed line is the full-year schedule: 1 push-up on day 1, one more every day, up to {challenge.daysInYear} on
              the final day. The solid line is {ownerPossessive} cumulative push-ups actually counted.
            </p>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-[0.82rem] text-muted">
            <span className="inline-flex items-center gap-2">
              <svg width="28" height="8" viewBox="0 0 28 8" aria-hidden="true">
                <line x1="1" y1="4" x2="27" y2="4" stroke="#6b8afd" strokeWidth="2" strokeDasharray="5 5" strokeLinecap="round" />
              </svg>
              Plan
            </span>
            <span className="inline-flex items-center gap-2">
              <svg width="28" height="8" viewBox="0 0 28 8" aria-hidden="true">
                <line x1="1" y1="4" x2="27" y2="4" stroke="#35d07f" strokeWidth="2.6" strokeLinecap="round" />
              </svg>
              Counted
            </span>
          </div>
        </div>
        <div className="mt-5">
          <ProgressChart chart={chart} daysInYear={challenge.daysInYear} year={challenge.year} ownerName={user.displayName} />
        </div>
        <p className="mt-3 text-[0.83rem] leading-relaxed text-muted">
          {formatNumber(actualTotal)} push-ups counted by day {chart.lastActiveDay || Math.max(1, challenge.day)} · full-year plan:{' '}
          {formatNumber(challenge.totalReps)} push-ups · {stats.completedDays} of {challenge.daysInYear} days completed
          {stats.completedDays > 0 ? ` · average ${formatNumber(stats.avgPerDay)} per completed day` : ''}.
        </p>
      </section>

      {pastResults.length > 0 ? (
        <section className="stage mt-4 lg:mt-5" aria-labelledby="past-title">
          <h2 id="past-title" className="display-title text-[2rem] sm:text-[2.35rem]">
            Past years.
          </h2>
          <p className="mt-2 max-w-[62ch] text-[0.9rem] leading-relaxed text-muted">
            Each January starts a fresh challenge. Archived results stay here. A winner completed every day of that year.
          </p>
          <div className="mt-5 space-y-2.5">
            {pastResults.map((result) => (
              <div
                key={result.year}
                className="flex flex-col gap-4 rounded-2xl border border-line bg-ink/40 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
              >
                <div className="flex items-center gap-3">
                  <span className="font-display text-[2.1rem] font-extrabold leading-none tabular-nums text-chalk">{result.year}</span>
                  <StatusPill status={result.status} />
                </div>
                <div className="grid grid-cols-2 gap-x-5 gap-y-2.5 sm:grid-cols-4 sm:gap-7">
                  <div>
                    <p className="score-label text-[0.72rem]">Completed days</p>
                    <p className="mt-1 text-[0.88rem] font-semibold tabular-nums">{result.completedDays}</p>
                  </div>
                  <div>
                    <p className="score-label text-[0.72rem]">Last day</p>
                    <p className="mt-1 text-[0.88rem] font-semibold tabular-nums">{result.lastSuccessfulDay || '—'}</p>
                  </div>
                  <div>
                    <p className="score-label text-[0.72rem]">Best streak</p>
                    <p className="mt-1 text-[0.88rem] font-semibold tabular-nums">
                      {result.bestStreak} {result.bestStreak === 1 ? 'day' : 'days'}
                    </p>
                  </div>
                  <div>
                    <p className="score-label text-[0.72rem]">Total push-ups</p>
                    <p className="mt-1 text-[0.88rem] font-semibold tabular-nums">{formatNumber(result.totalPushups)}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
