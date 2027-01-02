import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Wordmark } from '@/components/Wordmark';
import { YearStairs } from '@/components/YearStairs';
import { CheckIcon, ShieldIcon } from '@/components/Icons';
import { challengeAt, formatNumber, totalRepsForYear } from '@/lib/challenge';
import { DEFAULT_PUSHUP_CONFIG } from '@/lib/pushup';
import { getDb } from '@/lib/server/db';
import { getSession } from '@/lib/server/http';
import { getChallengeOverview } from '@/lib/server/read-models';
import { serverNow } from '@/lib/server/time';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const challenge = challengeAt(serverNow());
  return {
    title: 'OneMore — Last Man Standing',
    description: `One push-up on 1 January. ${challenge.daysInYear} on 31 December. One more every day, no second chances. OneMore is a global Last Man Standing push-up challenge.`,
  };
}

/** Daily targets for fixed calendar dates, adjusted for leap years. */
function ladderForYear(year: number) {
  const dayOfYear = (month: number, day: number) =>
    Math.round((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86_400_000) + 1;
  return [
    { label: '1 January', value: 1 },
    { label: '7 January', value: 7 },
    { label: '31 January', value: 31 },
    { label: '30 June', value: dayOfYear(6, 30) },
    { label: '30 September', value: dayOfYear(9, 30) },
    { label: '31 December', value: dayOfYear(12, 31) },
  ];
}

export default async function LandingPage() {
  const db = await getDb();
  const session = await getSession(db);
  if (session) redirect('/dashboard');

  const now = serverNow();
  const overview = await getChallengeOverview(db, '', 'all', 'lastDay', now);
  const { challenge, stats } = overview;
  const yearTotal = totalRepsForYear(challenge.year);
  const ladder = ladderForYear(challenge.year);

  return (
    <div className="min-h-dvh overflow-x-clip">
      <header className="relative z-20">
        <div className="wrap flex h-20 items-center justify-between gap-4">
          <Wordmark href="/" />
          <nav className="hidden items-center gap-7 text-[0.9rem] font-medium text-muted md:flex" aria-label="Main">
            <a href="#rules" className="transition-colors hover:text-chalk">
              The rules
            </a>
            <a href="#camera" className="transition-colors hover:text-chalk">
              Camera counting
            </a>
            <Link href="/login" className="transition-colors hover:text-chalk">
              Restore account
            </Link>
          </nav>
          <div className="flex items-center gap-1.5">
            <Link href="/login" className="btn btn-quiet btn-sm md:hidden">
              Restore
            </Link>
            <Link href="/register" className="btn btn-primary btn-sm">
              Create account
            </Link>
          </div>
        </div>
      </header>

      <main id="main">
        <section className="relative pb-14 pt-7 sm:pt-12 md:pb-20 md:pt-16">
          <div className="wrap">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-2 rounded-full border border-amber/35 bg-amber/10 px-3.5 py-1.5 font-display text-[0.98rem] font-semibold uppercase leading-none tracking-[0.09em] text-amber">
                <span className="h-1.5 w-1.5 rounded-full bg-amber" aria-hidden="true" />
                {challenge.year} challenge
              </span>
              <span className="inline-flex items-center rounded-full border border-line px-3.5 py-1.5 font-display text-[0.98rem] font-semibold uppercase leading-none tracking-[0.09em] text-[#c3cad2]">
                Day {challenge.day} of {challenge.daysInYear}
              </span>
              <span className="hidden items-center rounded-full border border-line px-3.5 py-1.5 font-display text-[0.98rem] font-semibold uppercase leading-none tracking-[0.09em] text-[#c3cad2] sm:inline-flex">
                Today&apos;s target: {formatNumber(challenge.target)} push-ups
              </span>
            </div>

            <h1 className="display-title mt-7 text-[clamp(4.25rem,13.4vw,11rem)] uppercase leading-[0.8] tracking-[-0.015em] sm:mt-9">
              <span className="block">One more.</span>
              <span className="block">Every single day.</span>
            </h1>

            <div className="mt-8 flex flex-col gap-7 md:mt-10 lg:flex-row lg:items-end lg:justify-between">
              <p className="max-w-[48ch] text-[1.08rem] leading-relaxed text-[#b9c2cc] sm:text-[1.16rem]">
                1 push-up on 1 January. {challenge.daysInYear} on 31 December.{' '}
                {formatNumber(yearTotal)} in a year. Miss one deadline and you are out.
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Link href="/register" className="btn btn-primary btn-lg">
                  Create your account
                </Link>
                <Link href="/login" className="btn btn-quiet">
                  Restore account
                </Link>
              </div>
            </div>

            <div className="mt-9 flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-line pt-5 text-[0.88rem] text-muted sm:mt-11">
              {stats.registeredPlayers > 0 ? (
                <>
                  <span>
                    <strong className="mr-1.5 font-num text-[1.65rem] font-extrabold tracking-tight text-chalk">
                      {formatNumber(stats.activePlayers)}
                    </strong>
                    still standing
                  </span>
                  <span>
                    <strong className="mr-1.5 font-num text-[1.65rem] font-extrabold tracking-tight text-chalk">
                      {formatNumber(stats.eliminatedPlayers)}
                    </strong>
                    already out
                  </span>
                  <span>
                    <strong className="mr-1.5 font-num text-[1.65rem] font-extrabold tracking-tight text-chalk">
                      {formatNumber(stats.totalPushups)}
                    </strong>
                    push-ups counted
                  </span>
                </>
              ) : (
                <span>The field is empty. The first deadline draws the first line.</span>
              )}
              <span className="ml-auto hidden items-center gap-2 font-display text-[0.95rem] font-semibold uppercase tracking-[0.09em] text-muted sm:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-turf" aria-hidden="true" />
Every day closes at 00:00 UTC+01:00
              </span>
            </div>
          </div>

          <div className="wrap mt-8 sm:mt-11">
            <YearStairs challenge={challenge} />
          </div>
        </section>

        <section id="rules" className="border-t border-line py-20 md:py-28">
          <div className="wrap">
            <div className="grid gap-10 lg:grid-cols-12 lg:gap-14">
              <div className="lg:col-span-7">
                <h2 className="display-title text-[clamp(2.8rem,6vw,5rem)]">
                  Do one more than yesterday. Every day. Until 31 December.
                </h2>
                <p className="mt-6 max-w-[54ch] text-[1.02rem] leading-relaxed text-[#b2bcc8]">
                  Everyone starts on 1 January. Everybody has the same target on the same day. There are no jokers, no
                  make-up days and no second chance. Finish the year and you win. If several people make it, several
                  people win.
                </p>
                <p className="mt-4 max-w-[54ch] text-[1.02rem] leading-relaxed text-[#b2bcc8]">
                  In a leap year the calendar adds a day: the last target becomes 366 and the year totals{' '}
                  {formatNumber(totalRepsForYear(2028))} push-ups.
                </p>
                <div className="mt-8 flex flex-wrap gap-2.5">
                  {['No jokers', 'No make-up days', 'No resets'].map((item) => (
                    <span key={item} className="inline-flex items-center gap-2 rounded-full border border-line px-3.5 py-1.5 text-[0.84rem] font-medium text-[#cdd4dc]">
                      <span className="h-1.5 w-1.5 rounded-full bg-danger" aria-hidden="true" />
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="panel-flat overflow-hidden">
                  <div className="flex items-baseline justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
                    <span className="score-label">The ladder</span>
                    <span className="text-[0.8rem] text-muted">Daily target</span>
                  </div>
                  <dl className="divide-y divide-line">
                    {ladder.map((row) => (
                      <div key={row.label} className="flex items-baseline justify-between gap-4 px-5 py-3.5 sm:px-6">
                        <dt className="text-[0.95rem] text-[#b9c2cc]">{row.label}</dt>
                        <dd className="font-num text-[1.75rem] font-extrabold text-chalk">
                          {row.value}
                          <span className="ml-1.5 font-sans text-[0.75rem] font-medium normal-case tracking-normal text-muted">
                            {row.value === 1 ? 'rep' : 'reps'}
                          </span>
                        </dd>
                      </div>
                    ))}
                    <div className="flex items-baseline justify-between gap-4 bg-panel-2 px-5 py-4 sm:px-6">
                      <dt className="font-display text-[1.02rem] font-semibold uppercase tracking-[0.1em] text-amber">Full year</dt>
                      <dd className="font-num text-[2rem] font-extrabold text-amber">{formatNumber(yearTotal)} total</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </div>

            <div className="mt-12 grid overflow-hidden rounded-[28px] border border-line bg-panel md:mt-16 lg:grid-cols-12">
              <div className="border-b border-line p-7 sm:p-9 lg:col-span-7 lg:border-b-0 lg:border-r">
                <p className="score-label">The deadline</p>
                <p className="mt-4 font-num text-[clamp(3.4rem,8vw,6.6rem)] font-black uppercase leading-[0.82] text-chalk">
                  Midnight is
                  <br />
                  midnight in <span className="text-amber">UTC+01:00.</span>
                </p>
              </div>
              <div className="flex flex-col justify-center gap-4 p-7 sm:p-9 lg:col-span-5">
                <p className="text-[0.98rem] leading-relaxed text-[#b9c2cc]">
                  Every challenge day opens at 00:00 and closes at 00:00 the next day in <strong className="font-semibold text-chalk">Etc/GMT-1</strong>, with no daylight saving. Travel, change your phone clock or move time zones: the deadline does not move.
                </p>
                <p className="text-[0.98rem] leading-relaxed text-[#b9c2cc]">
                  The server keeps the time. When midnight passes without a completed target, the account is eliminated. Permanently.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section id="camera" className="border-t border-line py-20 md:py-28">
          <div className="wrap grid gap-10 lg:grid-cols-12 lg:gap-14">
            <div className="lg:col-span-6">
              <h2 className="display-title text-[clamp(2.8rem,5.6vw,4.7rem)]">
                Your camera counts.
                <br />
                The video stays with you.
              </h2>
              <p className="mt-6 max-w-[52ch] text-[1.02rem] leading-relaxed text-[#b2bcc8]">
                OneMore uses MediaPipe Pose Landmarker in your browser. Your camera feed is processed on your device and never uploaded or stored. Only confirmed repetitions and timing metadata reach the server.
              </p>
              <p className="mt-4 max-w-[52ch] text-[1.02rem] leading-relaxed text-[#b2bcc8]">
                There is no manual rep button. Before your first set you finish a short calibration, then the tracker follows your shoulder, elbow, wrist and hip from the side.
              </p>
              <div className="mt-7 flex items-start gap-3 rounded-2xl border border-line bg-panel px-4 py-4 text-[0.9rem] leading-relaxed text-[#b9c2cc]">
                <ShieldIcon size={20} className="mt-0.5 shrink-0 text-cobalt" />
                <p>
                  Browser pose detection is not cheat-proof. We check every set against server time, repetition timing and physical limits, and keep a traceable history. Honest verification, not magic.
                </p>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="stage">
                <div className="flex items-center justify-between gap-4">
                  <p className="score-label">The rep gate</p>
                  <span className="inline-flex items-center gap-2 rounded-full border border-cobalt/35 bg-cobalt/10 px-3 py-1 font-display text-[0.88rem] font-semibold uppercase tracking-[0.09em] text-[#b9c5ff]">
                    <span className="h-1.5 w-1.5 rounded-full bg-cobalt" aria-hidden="true" />
                    On-device
                  </span>
                </div>

                <div className="mt-6 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2">
                  <div className="bg-ink p-5 sm:p-6">
                    <p className="score-label text-[#9fb1ff]">Down</p>
                    <p className="mt-3 font-num text-[4.6rem] font-black leading-none text-chalk">
                      &lt;{DEFAULT_PUSHUP_CONFIG.downAngle}<span className="text-[2rem] text-muted">°</span>
                    </p>
                    <p className="mt-3 text-[0.9rem] leading-relaxed text-muted">
                      The elbow angle drops below {DEFAULT_PUSHUP_CONFIG.downAngle}° and the bottom position is held long
                      enough to count.
                    </p>
                  </div>
                  <div className="bg-ink p-5 sm:p-6">
                    <p className="score-label text-turf">Up</p>
                    <p className="mt-3 font-num text-[4.6rem] font-black leading-none text-chalk">
                      &gt;{DEFAULT_PUSHUP_CONFIG.upAngle}<span className="text-[2rem] text-muted">°</span>
                    </p>
                    <p className="mt-3 text-[0.9rem] leading-relaxed text-muted">
                      The elbow extends past {DEFAULT_PUSHUP_CONFIG.upAngle}° again. Only then does one full repetition
                      count.
                    </p>
                  </div>
                </div>

                <ul className="mt-6 space-y-3 text-[0.92rem] text-[#c0c8d1]">
                  {[
                    'Shoulder, elbow, wrist and hip must be visible with a straight torso line.',
                    'Half reps, bounces, rapid-fire counts and dropped poses are rejected.',
                    'Every confirmed set is stored with server timestamps and can be reviewed.',
                  ].map((line) => (
                    <li key={line} className="flex items-start gap-3">
                      <CheckIcon size={17} className="mt-0.5 shrink-0 text-turf" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section className="bg-amber text-ink">
          <div className="wrap flex flex-col gap-8 py-16 md:flex-row md:items-end md:justify-between md:py-20">
            <div>
              <p className="font-display text-[1.05rem] font-bold uppercase tracking-[0.12em] text-ink/70">Last Man Standing</p>
              <h2 className="display-title mt-3 text-[clamp(3.4rem,8vw,7.2rem)] uppercase leading-[0.82]">
                {challenge.daysInYear} days.
                <br />
                No second chances.
              </h2>
            </div>
            <div className="flex shrink-0 flex-col items-start gap-3 md:items-end">
              <Link href="/register" className="btn btn-lg bg-ink text-chalk hover:bg-[#151b23]">
                Create your account
              </Link>
              <Link href="/login" className="link-underline text-[0.92rem] font-semibold text-ink/80 hover:text-ink">
                I have a recovery code
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="wrap flex flex-col gap-5 py-8 text-[0.82rem] text-muted sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Wordmark href="/" size="sm" />
            <span className="hidden text-muted/80 sm:inline">Last Man Standing</span>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <a href="#rules" className="hover:text-chalk">
              The rules
            </a>
            <a href="#camera" className="hover:text-chalk">
              Camera counting
            </a>
            <Link href="/register" className="hover:text-chalk">
              Create account
            </Link>
            <Link href="/login" className="hover:text-chalk">
              Restore account
            </Link>
          </div>
          <p className="text-muted/80">All deadlines use UTC+01:00 (Etc/GMT-1).</p>
        </div>
      </footer>
    </div>
  );
}
