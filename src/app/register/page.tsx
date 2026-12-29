import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Wordmark } from '@/components/Wordmark';
import { RegisterForm } from '@/components/RegisterForm';
import { challengeAt, formatNumber } from '@/lib/challenge';
import { getDb } from '@/lib/server/db';
import { getSession } from '@/lib/server/http';
import { serverNow } from '@/lib/server/time';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Create account' };

export default async function RegisterPage() {
  const db = await getDb();
  const session = await getSession(db);
  if (session) redirect('/dashboard');

  const now = serverNow();
  const ctx = challengeAt(now);
  const lateJoin = ctx.phase !== 'ACTIVE' || ctx.day > 1;

  return (
    <div className="min-h-dvh">
      <header className="wrap flex h-20 items-center justify-between">
        <Wordmark href="/" />
        <Link href="/" className="btn btn-quiet btn-sm">
          Back to home
        </Link>
      </header>

      <main id="main" className="wrap grid gap-10 pb-20 pt-3 lg:grid-cols-12 lg:gap-12 lg:pt-7">
        <aside className="relative hidden min-h-[620px] flex-col justify-between overflow-hidden rounded-[28px] border border-line bg-panel p-9 lg:col-span-5 lg:flex xl:p-11">
          <div>
            <p className="score-label">{ctx.year} challenge</p>
            <p className="display-title mt-6 text-[clamp(4rem,5.6vw,5.6rem)] leading-[0.84]">
              1, 2, 3…
              <br />
              all the way
              <br />
              to {ctx.daysInYear}.
            </p>
            <p className="mt-6 max-w-[31ch] text-[1rem] leading-relaxed text-[#b9c2cc]">
              One rep more each day. One shared start. Everyone who reaches 31 December wins. Miss a single deadline
              and the year is over.
            </p>
          </div>

          <div className="relative">
            <div className="flex items-end gap-1.5" aria-hidden="true">
              {[10, 16, 24, 33, 44, 57, 72, 90].map((h, i) => (
                <span
                  key={i}
                  className={`w-full rounded-t-[3px] ${i === 7 ? 'bg-amber' : i >= 4 ? 'bg-cobalt/80' : 'bg-[#25303c]'}`}
                  style={{ height: `${h}px` }}
                />
              ))}
            </div>
            <div className="mt-5 flex items-baseline justify-between border-t border-line pt-5">
              <div>
                <p className="score-label">Today</p>
                <p className="mt-2 font-num text-[2.3rem] font-extrabold leading-none">
                  Day {ctx.day}
                  <span className="ml-2 font-sans text-[0.85rem] font-medium tracking-normal text-muted">
                    target {formatNumber(ctx.target)}
                  </span>
                </p>
              </div>
              <p className="font-display text-[0.95rem] font-semibold uppercase tracking-[0.1em] text-muted">
                UTC+01:00
              </p>
            </div>
          </div>
        </aside>

        <section className="lg:col-span-7 lg:pt-2 xl:col-span-6 xl:col-start-7">
          <RegisterForm
            year={ctx.year}
            day={ctx.day}
            daysInYear={ctx.daysInYear}
            target={ctx.target}
            lateJoin={lateJoin}
          />
        </section>
      </main>
    </div>
  );
}
