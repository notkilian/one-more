import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CheckIcon } from '@/components/Icons';
import { TrainingArena } from '@/components/TrainingArena';
import { formatNumber } from '@/lib/challenge';
import { getDb } from '@/lib/server/db';
import { getSession } from '@/lib/server/http';
import { getDashboardData } from '@/lib/server/read-models';
import { serverNow } from '@/lib/server/time';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Training' };

export default async function TrainPage() {
  const db = await getDb();
  const session = await getSession(db);
  if (!session) redirect('/login');

  const data = await getDashboardData(db, session.user.id, serverNow());
  const { user, today, challenge } = data;

  if (user.status === 'ELIMINATED') {
    return (
      <div className="wrap pt-6 md:pt-10">
        <div className="stage mx-auto max-w-[720px] text-center">
          <p className="score-label text-danger">Training locked</p>
          <h1 className="display-title mt-3 text-[clamp(2.8rem,7vw,4.8rem)]">You&apos;re out of the running.</h1>
          <p className="mx-auto mt-4 max-w-[46ch] text-[1.02rem] leading-relaxed text-[#c0c8d1]">
            Eliminated accounts cannot submit challenge repetitions. You can still test the camera tracker in the test
            area, watch the field and come back for the next challenge.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link href="/test" className="btn btn-primary">
              Open test area
            </Link>
            <Link href="/challenge" className="btn btn-ghost">
              Watch the challenge
            </Link>
            <Link href="/dashboard" className="btn btn-ghost">
              Back to home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (user.status === 'DAY_COMPLETED' || user.status === 'WINNER' || !today || today.status === 'COMPLETED') {
    const wonYear = user.status === 'WINNER' || challenge.nextTarget == null;
    return (
      <div className="wrap pt-6 md:pt-10">
        <div className="stage mx-auto max-w-[720px] text-center">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-turf/12 text-turf">
            <CheckIcon size={34} strokeWidth={2.4} />
          </span>
          <p className="score-label mt-5 text-turf">{wonYear ? 'Year completed' : 'Day completed'}</p>
          <h1 className="display-title mt-3 text-[clamp(2.8rem,7vw,4.8rem)]">
            {wonYear ? 'You went the whole year.' : 'Today\u2019s target is already done.'}
          </h1>
          <p className="mx-auto mt-4 max-w-[46ch] text-[1.02rem] leading-relaxed text-[#c0c8d1]">
            {wonYear
              ? `You completed all ${formatNumber(today?.target ?? challenge.target)} push-ups on day ${challenge.day}, the final day of the ${challenge.year} challenge. Your winner result is locked in and will be archived when the year closes.`
              : `You completed all ${formatNumber(today?.target ?? challenge.target)} push-ups for day ${challenge.day}. Training reopens at 00:00 UTC+01:00 with a target of ${challenge.nextTarget ?? challenge.target}.`}
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link href="/dashboard" className="btn btn-primary">
              Back to home
            </Link>
            <Link href="/test" className="btn btn-ghost">
              Test the tracker
            </Link>
            <Link href="/profile" className="btn btn-ghost">
              See your year
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <TrainingArena
      userId={user.id}
      calibratedAt={user.calibratedAt}
      serverNow={data.serverNow}
      year={challenge.year}
      day={challenge.day}
      target={challenge.target}
      daysInYear={challenge.daysInYear}
      nextTarget={challenge.nextTarget}
      deadlineAt={challenge.deadlineAt}
      initialCompleted={today.completed}
      initialRemaining={today.remaining}
    />
  );
}
