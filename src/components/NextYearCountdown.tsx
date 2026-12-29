'use client';

import { useServerClock } from '@/lib/client/useServerClock';

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Countdown to the next challenge start, shown as days + HH:MM:SS. */
export function NextYearCountdown({ startAt, initialServerNow }: { startAt: number; initialServerNow: number }) {
  const { now } = useServerClock(initialServerNow);
  const remaining = now == null ? null : Math.max(0, startAt - now);
  if (remaining == null) {
    return <p className="mt-2 font-num text-[2.2rem] font-extrabold text-amber">--d --:--:--</p>;
  }
  const days = Math.floor(remaining / 86_400_000);
  const hours = Math.floor((remaining % 86_400_000) / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  const seconds = Math.floor((remaining % 60_000) / 1000);
  return (
    <p
      className="mt-2 font-num text-[clamp(2.2rem,5vw,3rem)] font-extrabold leading-none text-amber tabular-nums"
      role="timer"
      aria-label={`${days} days, ${hours} hours, ${minutes} minutes until the next challenge starts`}
    >
      {days}
      <span className="mr-2 font-sans text-[0.8rem] font-medium tracking-normal text-muted">days</span>
      {pad(hours)}:{pad(minutes)}:{pad(seconds)}
    </p>
  );
}
