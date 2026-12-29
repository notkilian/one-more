import { describe, expect, it } from 'vitest';
import {
  challengeAt,
  challengeEnd,
  challengeStart,
  challengeYearAt,
  deadlineForDay,
  dayStart,
  daysInYear,
  formatCountdown,
  isLeapYear,
  targetForDay,
  totalRepsForYear,
  zonedParts,
  zonedToUtc,
} from '@/lib/challenge';

const T = (y: number, m: number, d: number, h = 0, min = 0, s = 0, ms = 0) => zonedToUtc(y, m, d, h, min, s, ms);

describe('challenge calendar', () => {
  it('uses a fixed UTC+01:00 timezone with the correct POSIX sign', () => {
    // 1 Jan 2026 00:00 UTC+01:00 is 31 Dec 2025 23:00 UTC.
    expect(challengeStart(2026)).toBe(Date.UTC(2025, 11, 31, 23, 0, 0, 0));
    expect(zonedParts(challengeStart(2026))).toMatchObject({ year: 2026, month: 1, day: 1, hour: 0 });
    // No daylight saving in July: midnight local is still 23:00 UTC the day before.
    expect(zonedToUtc(2026, 7, 1, 0, 0, 0)).toBe(Date.UTC(2026, 5, 30, 23, 0, 0));
    expect(challengeYearAt(Date.UTC(2026, 11, 31, 22, 59, 59))).toBe(2026);
    expect(challengeYearAt(Date.UTC(2026, 11, 31, 23, 0, 0))).toBe(2027);
  });

  it('does not trust a browser timezone: challengeAt only uses the passed instant', () => {
    // 30 June 2026 23:30 UTC is already 1 July 00:30 in UTC+01:00 -> day 182.
    const ctx = challengeAt(Date.UTC(2026, 5, 30, 23, 30, 0));
    expect(ctx.year).toBe(2026);
    expect(ctx.day).toBe(182);
    expect(ctx.target).toBe(182);
    // 30 June 22:59:59 UTC is still 30 June 23:59:59 local -> day 181.
    expect(challengeAt(Date.UTC(2026, 5, 30, 22, 59, 59)).day).toBe(181);
  });

  it('matches the target table for 2026', () => {
    const cases: Array<[number, number, number]> = [
      [1, 1, 1],
      [1, 2, 2],
      [1, 3, 3],
      [1, 7, 7],
      [1, 14, 14],
      [1, 31, 31],
      [2, 28, 59],
      [3, 31, 90],
      [6, 30, 181],
      [9, 30, 273],
      [12, 31, 365],
    ];
    for (const [month, date, expected] of cases) {
      const ctx = challengeAt(T(2026, month, date, 12));
      expect(ctx.day, `${date}.${month}.2026`).toBe(expected);
      expect(ctx.target).toBe(expected);
      expect(targetForDay(ctx.day)).toBe(expected);
    }
    expect(daysInYear(2026)).toBe(365);
    expect(totalRepsForYear(2026)).toBe(66_795);
  });

  it('handles leap years dynamically', () => {
    expect(isLeapYear(2028)).toBe(true);
    expect(isLeapYear(2100)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(daysInYear(2028)).toBe(366);
    expect(totalRepsForYear(2028)).toBe(67_161);
    expect(challengeAt(T(2028, 2, 28, 20)).day).toBe(59);
    expect(challengeAt(T(2028, 2, 29, 12)).day).toBe(60);
    expect(challengeAt(T(2028, 3, 1, 12)).day).toBe(61);
    expect(challengeAt(T(2028, 12, 31, 23, 59, 59, 999))).toMatchObject({ day: 366, target: 366, nextTarget: null });
  });

  it('puts every deadline at the following midnight UTC+01:00', () => {
    expect(deadlineForDay(2026, 1)).toBe(T(2026, 1, 2, 0, 0, 0));
    expect(deadlineForDay(2026, 365)).toBe(T(2027, 1, 1, 0, 0, 0));
    expect(challengeEnd(2026)).toBe(challengeStart(2027));
    expect(dayStart(2026, 28)).toBe(T(2026, 1, 28, 0, 0, 0));

    const justBefore = challengeAt(T(2026, 1, 1, 23, 59, 59, 999));
    expect(justBefore.day).toBe(1);
    expect(justBefore.timeRemainingMs).toBe(1);

    const atDeadline = challengeAt(T(2026, 1, 2, 0, 0, 0, 0));
    expect(atDeadline.day).toBe(2);
    expect(atDeadline.target).toBe(2);
    expect(atDeadline.timeRemainingMs).toBe(86_400_000);
  });

  it('rolls over at New Year midnight without a gap or overlap', () => {
    const lastInstant = T(2026, 12, 31, 23, 59, 59, 999);
    const before = challengeAt(lastInstant);
    expect(before.year).toBe(2026);
    expect(before.day).toBe(365);
    expect(before.deadlineAt).toBe(T(2027, 1, 1, 0, 0, 0));
    expect(before.nextTarget).toBeNull();

    const firstInstant = T(2027, 1, 1, 0, 0, 0);
    const after = challengeAt(firstInstant);
    expect(after.year).toBe(2027);
    expect(after.day).toBe(1);
    expect(after.target).toBe(1);
    expect(after.nextTarget).toBe(2);
    expect(after.dayStartAt).toBe(before.deadlineAt);
  });

  it('rejects invalid days and formats countdowns', () => {
    expect(() => deadlineForDay(2026, 366)).toThrow(RangeError);
    expect(() => deadlineForDay(2028, 367)).toThrow(RangeError);
    expect(formatCountdown(4 * 3600_000 + 32 * 60_000 + 18_000)).toBe('04:32:18');
    expect(formatCountdown(1)).toBe('00:00:01');
    expect(formatCountdown(0)).toBe('00:00:00');
    expect(formatCountdown(-50)).toBe('00:00:00');
    expect(formatCountdown(86_400_000)).toBe('24:00:00');
  });
});
