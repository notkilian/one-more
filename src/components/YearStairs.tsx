import type { CSSProperties } from 'react';
import type { ChallengeDTO } from '@/lib/types';
import { formatNumber } from '@/lib/challenge';

/**
 * 365 (or 366) bars, each one step taller than the last. Past days are
 * cobalt, today is amber, future days wait in the dark.
 */
export function YearStairs({ challenge }: { challenge: ChallengeDTO }) {
  const { day, daysInYear, target } = challenge;
  return (
    <div aria-label={`Challenge staircase from day 1 to day ${daysInYear}. Today is day ${day}, target ${target} push-ups.`} role="img">
      <div className="flex h-[128px] items-end gap-0 sm:h-[190px] sm:gap-px md:h-[260px]">
        {Array.from({ length: daysInYear }, (_, index) => {
          const d = index + 1;
          const height = 7 + (d / daysInYear) * 93;
          const isToday = d === day;
          const isPast = d < day;
          return (
            <span
              key={d}
              className={`stair-bar min-w-0 flex-1 rounded-t-[1px] ${
                isToday ? 'relative z-10 bg-amber' : isPast ? 'bg-cobalt/80' : 'bg-[#1d2631]'
              }`}
              style={{ height: `${height}%`, '--i': d } as CSSProperties}
            />
          );
        })}
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-2 font-display text-[0.8rem] font-semibold uppercase tracking-[0.08em] text-muted sm:gap-3 sm:text-[0.95rem] sm:tracking-[0.1em]">
        <span className="whitespace-nowrap">Day 1: 1</span>
        <span className="text-right text-chalk">
          {day >= 1 && day < daysInYear ? `Today: day ${day}, ${formatNumber(target)} push-ups` : day >= daysInYear ? `Final day: ${daysInYear} push-ups` : `Starts January 1: 1 push-up`}
        </span>
        <span className="whitespace-nowrap">Day {daysInYear}: {daysInYear}</span>
      </div>
    </div>
  );
}
