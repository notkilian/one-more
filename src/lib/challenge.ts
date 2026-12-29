/**
 * Pure challenge calendar logic.
 *
 * The challenge uses one fixed timezone for the whole year: UTC+01:00 with no
 * daylight saving. `Etc/GMT-1` is the IANA name for that offset (POSIX signs
 * are inverted). All timestamps are handled as UTC epoch milliseconds.
 */

export const CHALLENGE_TIMEZONE = 'Etc/GMT-1';
export const CHALLENGE_UTC_OFFSET_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

export type ParticipantStatus = 'ACTIVE' | 'DAY_COMPLETED' | 'ELIMINATED' | 'WINNER';

export interface ChallengeContext {
  year: number;
  phase: 'ACTIVE' | 'UPCOMING' | 'ENDED';
  day: number;
  target: number;
  daysInYear: number;
  totalReps: number;
  startAt: number;
  endAt: number;
  dayStartAt: number;
  deadlineAt: number;
  nextTarget: number | null;
  timeRemainingMs: number;
}

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

export function totalRepsForYear(year: number): number {
  const n = daysInYear(year);
  return (n * (n + 1)) / 2;
}

/** Convert an epoch instant into calendar fields in fixed UTC+01:00. */
export function zonedParts(instantMs: number): ZonedParts {
  const d = new Date(instantMs + CHALLENGE_UTC_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
    weekday: d.getUTCDay(),
  };
}

/** Convert wall-clock fields at UTC+01:00 into a UTC epoch instant. */
export function zonedToUtc(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0,
): number {
  return Date.UTC(year, month - 1, day, hour, minute, second, ms) - CHALLENGE_UTC_OFFSET_MS;
}

/** 1 January, 00:00:00 UTC+01:00 of the given year. */
export function challengeStart(year: number): number {
  return zonedToUtc(year, 1, 1);
}

/** 1 January of the next year, 00:00:00 UTC+01:00 (exclusive end). */
export function challengeEnd(year: number): number {
  return zonedToUtc(year + 1, 1, 1);
}

export function challengeYearAt(instantMs: number): number {
  return zonedParts(instantMs).year;
}

/** Start instant of a challenge day (day 1 is 1 January). */
export function dayStart(year: number, day: number): number {
  assertValidDay(year, day);
  return challengeStart(year) + (day - 1) * DAY_MS;
}

/**
 * Exclusive deadline of a challenge day: 00:00:00 UTC+01:00 on the next day.
 * Completing a repetition at this exact instant is already too late.
 */
export function deadlineForDay(year: number, day: number): number {
  assertValidDay(year, day);
  return challengeStart(year) + day * DAY_MS;
}

export function targetForDay(day: number): number {
  if (!Number.isInteger(day) || day < 1 || day > 366) {
    throw new RangeError(`Invalid challenge day: ${day}`);
  }
  return day;
}

function assertValidDay(year: number, day: number): void {
  if (!Number.isInteger(day) || day < 1 || day > daysInYear(year)) {
    throw new RangeError(`Invalid challenge day ${day} for year ${year}`);
  }
}

/** The challenge that contains `instantMs` in UTC+01:00. */
export function challengeAt(instantMs: number, yearOverride?: number): ChallengeContext {
  const year = yearOverride ?? challengeYearAt(instantMs);
  const startAt = challengeStart(year);
  const endAt = challengeEnd(year);
  const n = daysInYear(year);
  const totalReps = totalRepsForYear(year);

  if (instantMs < startAt) {
    return {
      year,
      phase: 'UPCOMING',
      day: 0,
      target: 1,
      daysInYear: n,
      totalReps,
      startAt,
      endAt,
      dayStartAt: startAt,
      deadlineAt: startAt,
      nextTarget: 1,
      timeRemainingMs: startAt - instantMs,
    };
  }

  if (instantMs >= endAt) {
    return {
      year,
      phase: 'ENDED',
      day: n,
      target: n,
      daysInYear: n,
      totalReps,
      startAt,
      endAt,
      dayStartAt: startAt + (n - 1) * DAY_MS,
      deadlineAt: endAt,
      nextTarget: null,
      timeRemainingMs: 0,
    };
  }

  const day = Math.floor((instantMs - startAt) / DAY_MS) + 1;
  const dayStartAt = startAt + (day - 1) * DAY_MS;
  const deadlineAt = startAt + day * DAY_MS;

  return {
    year,
    phase: 'ACTIVE',
    day,
    target: day,
    daysInYear: n,
    totalReps,
    startAt,
    endAt,
    dayStartAt,
    deadlineAt,
    nextTarget: day < n ? day + 1 : null,
    timeRemainingMs: Math.max(0, deadlineAt - instantMs),
  };
}

/** Countdown as HH:MM:SS. Hours are not wrapped at 24. */
export function formatCountdown(ms: number): string {
  const totalSeconds = ms <= 0 ? 0 : Math.ceil(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((v) => String(v).padStart(2, '0')).join(':');
}

export function dayLabel(day: number): string {
  return `DAY ${String(day).padStart(3, '0')}`;
}

/** Calendar date in UTC+01:00, e.g. "28 Dec 2026". */
export function formatChallengeDate(instantMs: number, withTime = false): string {
  const parts = zonedParts(instantMs);
  const date = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(Date.UTC(parts.year, parts.month - 1, parts.day)));
  if (!withTime) return date;
  const time = [parts.hour, parts.minute, parts.second]
    .map((v) => String(v).padStart(2, '0'))
    .join(':');
  return `${date}, ${time}`;
}

/** Long date in the challenge timezone, e.g. "Saturday, 28 December 2026". */
export function formatLongDate(instantMs: number): string {
  const parts = zonedParts(instantMs);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(parts.year, parts.month - 1, parts.day)));
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

export function statusLabel(status: ParticipantStatus): string {
  switch (status) {
    case 'ACTIVE':
      return 'Active';
    case 'DAY_COMPLETED':
      return 'Day completed';
    case 'ELIMINATED':
      return 'Eliminated';
    case 'WINNER':
      return 'Winner';
  }
}
