'use client';

import { useCallback, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CountdownDisplay } from '@/components/Countdown';
import { RingDial } from '@/components/RingDial';
import { StatusPill } from '@/components/StatusPill';
import { CameraIcon, CheckIcon } from '@/components/Icons';
import { formatChallengeDate, formatLongDate, formatNumber } from '@/lib/challenge';
import { useServerClock } from '@/lib/client/useServerClock';
import type { DashboardData } from '@/lib/types';

export function DashboardHero({ data }: { data: DashboardData }) {
  const router = useRouter();
  const { now, fresh, resync } = useServerClock(data.serverNow);
  const { challenge, user, today, streak, stats } = data;
  const remainingMs = now == null ? null : Math.max(0, challenge.deadlineAt - now);
  const elapsed = remainingMs === 0;
  const refreshedFor = useRef<number | null>(null);
  const completedToday = user.status === 'DAY_COMPLETED' || today?.status === 'COMPLETED';
  const completed = today?.completed ?? 0;
  const target = today?.target ?? challenge.target;
  const remainingReps = today?.remaining ?? target;
  const firstName = user.displayName.split(/\s+/)[0] || user.displayName;
  const progressPct = target > 0 ? Math.round((completed / target) * 100) : 0;
  const yearPct = Math.round((challenge.day / challenge.daysInYear) * 100);

  useEffect(() => {
    if (!elapsed || !fresh) return;
    if (refreshedFor.current === challenge.deadlineAt) return;
    let cancelled = false;
    // Only mark the deadline as refreshed after the server clock answered and
    // the refresh request succeeded. While offline this waits for `fresh` to
    // flip back to true when the connection returns.
    void resync().then((ok) => {
      if (!ok || cancelled) return;
      refreshedFor.current = challenge.deadlineAt;
      router.refresh();
    });
    return () => {
      cancelled = true;
    };
  }, [elapsed, fresh, challenge.deadlineAt, resync, router]);

  const handleManualRefresh = useCallback(() => {
    void resync().then(() => router.refresh());
  }, [resync, router]);

  return (
    <div className="wrap pt-6 md:pt-9">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[0.86rem] text-muted">{formatLongDate(data.serverNow)}</p>
          <h1 className="display-title mt-1 text-[clamp(2rem,4.4vw,2.9rem)]">
            {completedToday ? `You held the line, ${firstName}.` : `Back for another day, ${firstName}.`}
          </h1>
        </div>
        <StatusPill status={user.status} />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-12 lg:gap-5">
        {/* Primary stage: target + dial */}
        <section className="stage flex flex-col overflow-hidden lg:col-span-7 xl:col-span-8" aria-label="Today's target and progress">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="score-label">Day {String(challenge.day).padStart(3, '0')}</p>
              <p className="mt-2 font-num text-[clamp(2.3rem,4.5vw,3.1rem)] font-extrabold leading-none">
                {formatNumber(target)}
                <span className="ml-2 font-sans text-[0.9rem] font-medium tracking-normal text-muted">push-ups today</span>
              </p>
            </div>
            <p className="hidden text-right text-[0.82rem] leading-relaxed text-muted sm:block">
              {formatChallengeDate(challenge.dayStartAt)}
              <br />
              <span className="text-muted/70">Closes {formatChallengeDate(challenge.deadlineAt, true)}</span>
            </p>
          </div>

          <div className="my-6 flex flex-1 items-center justify-center md:my-7">
            <RingDial
              completed={completed}
              target={target}
              variant={completedToday ? 'done' : 'active'}
              now={now}
              dayStartAt={challenge.dayStartAt}
              deadlineAt={challenge.deadlineAt}
              size={352}
            />
          </div>

          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line">
            <div className="bg-panel px-4 py-3.5">
              <p className="score-label text-[0.86rem]">Completed</p>
              <p className="mt-1.5 font-num text-[1.9rem] font-extrabold leading-none">
                {formatNumber(completed)}
                <span className="mx-1 text-[1.25rem] font-bold text-muted">/</span>
                <span className="text-[1.45rem] text-[#c8d0d9]">{formatNumber(target)}</span>
              </p>
            </div>
            <div className="bg-panel px-4 py-3.5">
              <p className="score-label text-[0.86rem]">Remaining</p>
              <p className={`mt-1.5 font-num text-[1.9rem] font-extrabold leading-none ${completedToday ? 'text-turf' : 'text-chalk'}`}>
                {formatNumber(remainingReps)}
              </p>
            </div>
          </div>
        </section>

        {/* Clock + action */}
        <aside className="stage flex flex-col justify-between lg:col-span-5 xl:col-span-4" aria-label={completedToday ? 'Day completed' : 'Time remaining'}>
          {completedToday ? (
            <>
              <div>
                <p className="inline-flex items-center gap-2.5 font-display text-[clamp(2.35rem,4.2vw,3rem)] font-extrabold uppercase leading-[0.9] text-turf">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-turf/15">
                    <CheckIcon size={20} strokeWidth={2.4} />
                  </span>
                  Day completed
                </p>
                <p className="mt-3 font-display text-[1.35rem] font-semibold uppercase leading-tight tracking-[0.05em] text-chalk">
                  You survived another day.
                </p>

                <div className="mt-6 flex items-baseline justify-between gap-4 border-t border-line pt-5">
                  <span className="score-label">Next target</span>
                  <span className="font-num text-[2.4rem] font-extrabold leading-none text-amber">
                    {challenge.nextTarget != null ? `${challenge.nextTarget} push-ups` : 'Final day'}
                  </span>
                </div>

                <div className="mt-6 border-t border-line pt-5">
                  <p className="score-label">Next deadline in</p>
                  <CountdownDisplay ms={remainingMs} className="mt-3 text-[clamp(2.8rem,5.2vw,3.55rem)]" />
                  <p className="mt-3 text-[0.84rem] leading-relaxed text-muted">
                    {elapsed
                      ? 'Midnight has passed. Syncing the new day with the server.'
                      : 'Until 00:00 UTC+01:00. The next target unlocks at midnight.'}
                  </p>
                </div>
              </div>

              <div className="mt-7">
                {elapsed ? (
                  <button type="button" onClick={handleManualRefresh} className="btn btn-ghost btn-block">
                    Refresh status
                  </button>
                ) : (
                  <Link href="/profile" className="btn btn-ghost btn-block">
                    See your year
                  </Link>
                )}
              </div>
            </>
          ) : (
            <>
              <div>
                <div className="flex items-center justify-between gap-3">
                  <p className="score-label">Time remaining</p>
                  <span className="inline-flex items-center gap-1.5 text-[0.72rem] text-muted" title="Countdown is synchronised with the server clock">
                    <span className={`h-1.5 w-1.5 rounded-full ${fresh ? 'bg-turf' : 'bg-amber'}`} aria-hidden="true" />
                    {fresh ? 'Server synced' : 'Last known server time'}
                  </span>
                </div>
                <CountdownDisplay ms={remainingMs} className="mt-3.5 text-[clamp(4rem,8.4vw,5.5rem)] xl:text-[clamp(3.6rem,4.2vw,4.7rem)]" />
                <p className="mt-3 text-[0.9rem] leading-relaxed text-muted">
                  {elapsed
                    ? 'The deadline has passed. Reconnect or refresh to sync your status with the server.'
                    : 'Until 00:00 UTC+01:00. The server keeps the clock, not your device.'}
                </p>

                <div className="mt-6 flex items-baseline justify-between gap-4 border-t border-line pt-5">
                  <span className="score-label">Next target</span>
                  <span className="font-num text-[2rem] font-extrabold leading-none text-[#d7dde4]">
                    {challenge.nextTarget != null ? `${challenge.nextTarget} push-ups` : 'Final day'}
                  </span>
                </div>
              </div>

              <div className="mt-7">
                <Link href="/train" className="btn btn-primary btn-lg btn-block" aria-disabled={elapsed ? true : undefined}>
                  <CameraIcon size={20} />
                  START TRAINING
                </Link>
                <p className="mt-3 text-center text-[0.8rem] leading-relaxed text-muted">
                  {elapsed
                    ? 'Deadline reached. Refresh before starting a new set.'
                    : `${formatNumber(remainingReps)} ${remainingReps === 1 ? 'rep' : 'reps'} left. Camera counts every full rep.`}
                </p>
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Field statistics rail */}
      <div className="stat-rail stat-rail-4 mt-4 lg:mt-5" aria-label="Challenge statistics">
        <div className="stat-cell">
          <p className="stat-label">Day streak</p>
          <p className="stat-value">
            {streak.current}
            <span className="ml-1.5 font-sans text-[0.82rem] font-medium tracking-normal text-muted">
              {streak.current === 1 ? 'day' : 'days'}
            </span>
          </p>
          <p className="stat-note">Best this year: {streak.best}</p>
        </div>
        <div className="stat-cell">
          <p className="stat-label">Active players</p>
          <p className="stat-value">{formatNumber(stats.activePlayers)}</p>
          <p className="stat-note">{formatNumber(stats.stillTrainingToday)} still training today</p>
        </div>
        <div className="stat-cell">
          <p className="stat-label">Eliminated</p>
          <p className="stat-value text-[#ff8b84]">{formatNumber(stats.eliminatedPlayers)}</p>
          <p className="stat-note">Out of the running</p>
        </div>
        <div className="stat-cell">
          <p className="stat-label">Year progress</p>
          <p className="stat-value">
            {challenge.day}
            <span className="ml-1 font-sans text-[0.82rem] font-medium tracking-normal text-muted">/ {challenge.daysInYear}</span>
          </p>
          <div className="mt-2.5 progress-track">
            <div className={`progress-fill ${completedToday ? 'is-good' : ''}`} style={{ width: `${yearPct}%` }} />
          </div>
          <p className="stat-note">{progressPct}% of today&apos;s reps done</p>
        </div>
      </div>
    </div>
  );
}
