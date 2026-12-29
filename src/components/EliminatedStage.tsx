import Link from 'next/link';
import { StatusPill } from '@/components/StatusPill';
import { NextYearCountdown } from '@/components/NextYearCountdown';
import { formatNumber, formatLongDate } from '@/lib/challenge';
import type { DashboardData } from '@/lib/types';

export function EliminatedStage({ data }: { data: DashboardData }) {
  const { user, stats, challenge, nextChallenge } = data;
  const lateJoin = user.joinedDay > 1 && user.lastSuccessfulDay === 0;
  const missedDay = user.eliminatedDay ?? user.lastSuccessfulDay + 1;

  return (
    <div className="wrap pt-6 md:pt-9">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[0.86rem] text-muted">{formatLongDate(data.serverNow)}</p>
          <h1 className="display-title mt-1 text-[clamp(2rem,4.4vw,2.9rem)]">The year goes on without you.</h1>
        </div>
        <StatusPill status="ELIMINATED" />
      </div>

      <section className="stage mt-5 overflow-hidden border-danger/25 p-0" aria-label="Eliminated from the challenge">
        <div className="grid lg:grid-cols-12">
          <div className="border-b border-line p-6 sm:p-9 lg:col-span-7 lg:border-b-0 lg:border-r lg:p-11">
            <p className="score-label text-danger">Eliminated</p>
            <p className="display-title mt-4 text-[clamp(3.6rem,8.4vw,6.9rem)] leading-[0.84]">You didn&apos;t make it.</p>
            <p className="mt-6 max-w-[50ch] text-[1.02rem] leading-relaxed text-[#c0c8d1]">
              {lateJoin ? (
                <>
                  You joined on day {user.joinedDay}, after day 1 had already been missed. Everyone starts on 1 January,
                  and days that pass cannot be made up.
                </>
              ) : (
                <>
                  Day {missedDay} closed at 00:00 UTC+01:00 before the target was complete. Missed days cannot be made
                  up, and this challenge has no reset or re-entry.
                </>
              )}
            </p>
            <p className="mt-4 max-w-[50ch] text-[1.02rem] leading-relaxed text-[#c0c8d1]">
              You can still test the camera tracker, follow the field, open profiles and watch the race to 31 December.
              Your next chance to compete starts on 1 January {challenge.year + 1}.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/challenge" className="btn btn-primary">
                Watch the challenge
              </Link>
              <Link href="/test" className="btn btn-ghost">
                Open test area
              </Link>
              <Link href="/friends" className="btn btn-ghost">
                Friends
              </Link>
            </div>
          </div>

          <div className="relative flex flex-col justify-between overflow-hidden bg-[#130e0f] p-6 sm:p-9 lg:col-span-5 lg:p-10">
            <div className="relative z-10">
              <p className="score-label">Last completed day</p>
              <p className="mt-2 font-num text-[clamp(4.6rem,10vw,6.2rem)] font-black leading-[0.82] text-chalk">
                {formatNumber(user.lastSuccessfulDay)}
              </p>
              <div className="mt-6 border-t border-line pt-5">
                <p className="score-label">Total push-ups</p>
                <p className="mt-2 font-num text-[2.5rem] font-extrabold leading-none text-chalk">
                  {formatNumber(user.totalPushups)}
                </p>
              </div>
            </div>

            <div className="relative z-10 mt-8 border-t border-line pt-5">
              <p className="score-label">Next challenge starts in</p>
              <NextYearCountdown startAt={nextChallenge.startAt} initialServerNow={data.serverNow} />
            </div>

            <span
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-8 -right-3 select-none font-display text-[11rem] font-black leading-none text-danger/[0.07]"
            >
              DNF
            </span>
          </div>
        </div>
      </section>

      <div className="stat-rail stat-rail-3 mt-4 lg:mt-5" aria-label="Field statistics">
        <div className="stat-cell">
          <p className="stat-label">Active players</p>
          <p className="stat-value">{formatNumber(stats.activePlayers)}</p>
          <p className="stat-note">Still alive this year</p>
        </div>
        <div className="stat-cell">
          <p className="stat-label">Eliminated</p>
          <p className="stat-value text-[#ff8b84]">{formatNumber(stats.eliminatedPlayers)}</p>
          <p className="stat-note">Including this account</p>
        </div>
        <div className="stat-cell">
          <p className="stat-label">Done today</p>
          <p className="stat-value">{formatNumber(stats.completedToday)}</p>
          <p className="stat-note">Survived day {challenge.day}</p>
        </div>
      </div>
    </div>
  );
}
