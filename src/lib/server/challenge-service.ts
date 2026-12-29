import crypto from 'node:crypto';
import type { Client } from '@libsql/client';
import {
  challengeAt,
  daysInYear,
  deadlineForDay,
  type ChallengeContext,
  type ParticipantStatus,
} from '@/lib/challenge';
import { validateSubmission } from '@/lib/plausibility';
import type { ChallengeDTO, TodayProgressDTO, TrainingResultDTO, TrainingSessionDTO } from '@/lib/types';
import { audit } from './audit';
import { all, one, run, withWriteTx, type Queryable } from './db';
import { AppError } from './errors';
import type { ProgressRow, TrainingSessionRow, UserRow } from './rows';
import { parseInput, submitTrainingSchema } from './validation';

export function challengeToDTO(ctx: ChallengeContext): ChallengeDTO {
  return {
    year: ctx.year,
    phase: ctx.phase,
    day: ctx.day,
    target: ctx.target,
    daysInYear: ctx.daysInYear,
    totalReps: ctx.totalReps,
    startAt: ctx.startAt,
    endAt: ctx.endAt,
    dayStartAt: ctx.dayStartAt,
    deadlineAt: ctx.deadlineAt,
    nextTarget: ctx.nextTarget,
    timezone: 'Etc/GMT-1',
  };
}

export function progressToDTO(row: ProgressRow): TodayProgressDTO {
  const completed = Math.min(row.completed_repetitions, row.target);
  return {
    day: row.challenge_day,
    target: row.target,
    completed,
    remaining: Math.max(0, row.target - completed),
    completedAt: row.completed_at,
    status: row.status,
  };
}

export function syntheticProgress(day: number, target: number, status: 'PENDING' | 'COMPLETED' | 'MISSED' = 'PENDING'): TodayProgressDTO {
  return { day, target, completed: 0, remaining: target, completedAt: null, status };
}

export function bestStreakFromSet(days: Set<number>): number {
  let best = 0;
  let runLength = 0;
  let previous = 0;
  for (const day of [...days].sort((a, b) => a - b)) {
    if (day === previous + 1) {
      runLength += 1;
    } else {
      runLength = 1;
    }
    if (runLength > best) best = runLength;
    previous = day;
  }
  return best;
}

/**
 * Current streak: consecutive completed days ending today (if today is done)
 * or yesterday (if today is still open). Eliminated participants have no
 * current streak.
 */
export function currentStreakFromSet(days: Set<number>, currentDay: number, status: ParticipantStatus): number {
  if (status === 'ELIMINATED') return 0;
  let cursor = status === 'DAY_COMPLETED' ? currentDay : currentDay - 1;
  let count = 0;
  while (cursor >= 1 && days.has(cursor)) {
    count += 1;
    cursor -= 1;
  }
  return count;
}

export async function getCompletedDaySet(q: Queryable, userId: string, year: number): Promise<Set<number>> {
  const rows = await all<{ challenge_day: number }>(
    q,
    `SELECT challenge_day FROM daily_progress
     WHERE user_id = ? AND challenge_year = ? AND status = 'COMPLETED'
     ORDER BY challenge_day`,
    [userId, year],
  );
  return new Set(rows.map((r) => r.challenge_day));
}

export async function getProgressRow(
  q: Queryable,
  userId: string,
  year: number,
  day: number,
): Promise<ProgressRow | null> {
  return one<ProgressRow>(
    q,
    'SELECT * FROM daily_progress WHERE user_id = ? AND challenge_year = ? AND challenge_day = ?',
    [userId, year, day],
  );
}

async function ensureProgressRow(
  q: Queryable,
  userId: string,
  ctx: ChallengeContext,
  now: number,
): Promise<ProgressRow> {
  await run(
    q,
    `INSERT INTO daily_progress (user_id, challenge_year, challenge_day, target, completed_repetitions, status, deadline, completed_at, updated_at)
     VALUES (?, ?, ?, ?, 0, 'PENDING', ?, NULL, ?)
     ON CONFLICT(user_id, challenge_year, challenge_day) DO NOTHING`,
    [userId, ctx.year, ctx.day, ctx.target, ctx.deadlineAt, now],
  );
  const row = await getProgressRow(q, userId, ctx.year, ctx.day);
  if (!row) throw new Error('Could not open daily progress.');
  return row;
}

async function archiveAndRollUser(
  tx: Queryable,
  user: UserRow,
  ctx: ChallengeContext,
  now: number,
): Promise<void> {
  const oldYear = user.challenge_year;
  const oldDays = daysInYear(oldYear);
  const completedSet = await getCompletedDaySet(tx, user.id, oldYear);
  const completedDays = completedSet.size;
  const bestStreak = Math.max(bestStreakFromSet(completedSet), user.streak_best);

  let archivedStatus: 'WINNER' | 'ELIMINATED';
  let eliminatedDay: number | null = user.eliminated_day;

  if (user.challenge_status === 'WINNER') {
    archivedStatus = 'WINNER';
  } else if (user.challenge_status !== 'ELIMINATED' && user.last_successful_day >= oldDays) {
    archivedStatus = 'WINNER';
    eliminatedDay = null;
  } else {
    archivedStatus = 'ELIMINATED';
    if (user.challenge_status !== 'ELIMINATED') {
      eliminatedDay = user.last_successful_day + 1;
    }
  }

  await run(
    tx,
    `INSERT INTO challenge_results (user_id, year, status, last_successful_day, total_pushups, best_streak, completed_days, eliminated_day, archived_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, year) DO UPDATE SET
       status = excluded.status,
       last_successful_day = excluded.last_successful_day,
       total_pushups = excluded.total_pushups,
       best_streak = excluded.best_streak,
       completed_days = excluded.completed_days,
       eliminated_day = excluded.eliminated_day,
       archived_at = excluded.archived_at`,
    [user.id, oldYear, archivedStatus, user.last_successful_day, user.total_pushups, bestStreak, completedDays, eliminatedDay, now],
  );

  await audit(tx, {
    userId: user.id,
    type: archivedStatus === 'WINNER' ? 'challenge.winner' : 'challenge.result_archived',
    detail: {
      year: oldYear,
      status: archivedStatus,
      lastSuccessfulDay: user.last_successful_day,
      totalPushups: user.total_pushups,
      completedDays,
    },
    now,
  });

  // A new calendar year starts a new challenge. Every existing account is
  // enrolled automatically. On day 1 that means ACTIVE; anyone whose account
  // only rolls over later has already missed day 1 and is eliminated.
  const lateAutoEnroll = ctx.day > 1;
  const nextStatus: ParticipantStatus = lateAutoEnroll ? 'ELIMINATED' : 'ACTIVE';
  const nextEliminatedDay = lateAutoEnroll ? 1 : null;
  const nextEliminatedAt = lateAutoEnroll ? deadlineForDay(ctx.year, 1) : null;

  await run(
    tx,
    `UPDATE users
     SET challenge_year = ?, challenge_status = ?, last_successful_day = 0, total_pushups = 0,
         streak_best = 0, eliminated_day = ?, eliminated_at = ?, joined_day = 1, updated_at = ?
     WHERE id = ?`,
    [ctx.year, nextStatus, nextEliminatedDay, nextEliminatedAt, now, user.id],
  );

  await audit(tx, {
    userId: user.id,
    type: 'challenge.rollover',
    detail: { fromYear: oldYear, toYear: ctx.year, nextStatus, archivedStatus },
    now,
  });
}

/**
 * Bring the database in line with trusted server time:
 * 1. ensure the current challenge row exists and older ones are completed,
 * 2. archive + roll accounts from previous years, deciding WINNER / ELIMINATED,
 * 3. eliminate current-year participants who missed a closed day's deadline.
 *
 * Called before every state read and mutation, so deadlines hold even when no
 * background worker is running and whenever the app was closed for days.
 */
export async function ensureChallengeState(db: Client, now: number): Promise<ChallengeContext> {
  const ctx = challengeAt(now);
  const closedDay = ctx.day - 1;

  // Read-only fast path: when the stored state already matches server time,
  // reads do not need a write transaction at all. This keeps page loads off
  // the write lock and avoids contention with other processes.
  const state = await one<{
    challenge_ok: number;
    other_challenge: number;
    old_users: number;
    stale_badge: number;
    pending_closed: number;
    lagging: number;
  }>(
    db,
    `SELECT
       EXISTS(SELECT 1 FROM challenges WHERE year = ? AND status = 'ACTIVE' AND start_at = ? AND end_at = ?) AS challenge_ok,
       EXISTS(SELECT 1 FROM challenges WHERE year <> ? AND status <> 'COMPLETED') AS other_challenge,
       EXISTS(SELECT 1 FROM users WHERE challenge_year < ?) AS old_users,
       EXISTS(SELECT 1 FROM users WHERE challenge_year = ? AND challenge_status = 'DAY_COMPLETED' AND last_successful_day < ?) AS stale_badge,
       EXISTS(SELECT 1 FROM daily_progress WHERE challenge_year = ? AND challenge_day <= ? AND status = 'PENDING') AS pending_closed,
       EXISTS(SELECT 1 FROM users WHERE challenge_year = ? AND challenge_status IN ('ACTIVE', 'DAY_COMPLETED') AND last_successful_day < ?) AS lagging`,
    [
      ctx.year,
      ctx.startAt,
      ctx.endAt,
      ctx.year,
      ctx.year,
      ctx.year,
      ctx.day,
      ctx.year,
      closedDay,
      ctx.year,
      closedDay,
    ],
  );
  if (
    state &&
    state.challenge_ok === 1 &&
    state.other_challenge === 0 &&
    state.old_users === 0 &&
    state.stale_badge === 0 &&
    (closedDay < 1 || (state.pending_closed === 0 && state.lagging === 0))
  ) {
    return ctx;
  }

  await withWriteTx(db, async (tx) => {
    await run(
      tx,
      `INSERT INTO challenges (year, start_at, end_at, timezone, status)
       VALUES (?, ?, ?, 'Etc/GMT-1', 'ACTIVE')
       ON CONFLICT(year) DO UPDATE SET start_at = excluded.start_at, end_at = excluded.end_at, timezone = excluded.timezone, status = 'ACTIVE'`,
      [ctx.year, ctx.startAt, ctx.endAt],
    );
    await run(tx, `UPDATE challenges SET status = 'COMPLETED' WHERE year <> ?`, [ctx.year]);

    // Accounts left in an older year have crossed a year boundary.
    const oldUsers = await all<UserRow>(tx, 'SELECT * FROM users WHERE challenge_year < ?', [ctx.year]);
    for (const user of oldUsers) {
      await archiveAndRollUser(tx, user, ctx, now);
    }

    // Day `ctx.day` started at 00:00 UTC+01:00; every earlier day is closed.
    if (closedDay >= 1) {
      await run(
        tx,
        `UPDATE daily_progress SET status = 'MISSED', updated_at = ?
         WHERE challenge_year = ? AND challenge_day <= ? AND status = 'PENDING'`,
        [now, ctx.year, closedDay],
      );
      // Yesterday's DAY_COMPLETED badge expires when a new day starts.
      await run(
        tx,
        `UPDATE users SET challenge_status = 'ACTIVE', updated_at = ?
         WHERE challenge_year = ? AND challenge_status = 'DAY_COMPLETED' AND last_successful_day < ?`,
        [now, ctx.year, ctx.day],
      );
      const lagging = await all<UserRow>(
        tx,
        `SELECT * FROM users
         WHERE challenge_year = ? AND challenge_status IN ('ACTIVE', 'DAY_COMPLETED') AND last_successful_day < ?`,
        [ctx.year, closedDay],
      );
      for (const user of lagging) {
        const missedDay = user.last_successful_day + 1;
        const eliminatedAt = deadlineForDay(ctx.year, missedDay);
        await run(
          tx,
          `UPDATE users SET challenge_status = 'ELIMINATED', eliminated_day = ?, eliminated_at = ?, updated_at = ? WHERE id = ?`,
          [missedDay, eliminatedAt, now, user.id],
        );
        await audit(tx, {
          userId: user.id,
          type: 'challenge.eliminated',
          detail: { year: ctx.year, missedDay, deadlineAt: eliminatedAt, detectedAt: now },
          now,
        });
      }
    }
  });
  return ctx;
}

export async function startTraining(
  db: Client,
  userId: string,
  now: number,
  ipHash?: string,
): Promise<TrainingSessionDTO> {
  await ensureChallengeState(db, now);
  return withWriteTx(db, async (tx) => {
    const ctx = challengeAt(now);
    const user = await one<UserRow>(tx, 'SELECT * FROM users WHERE id = ?', [userId]);
    if (!user) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to train.');

    if (user.challenge_status === 'ELIMINATED') {
      throw new AppError('ELIMINATED', 403, 'You are eliminated from this challenge and cannot submit repetitions.');
    }
    if (user.challenge_status === 'DAY_COMPLETED' || user.challenge_status === 'WINNER') {
      throw new AppError('ALREADY_COMPLETED', 409, "Today's target is already complete.");
    }
    if (user.challenge_status !== 'ACTIVE' || user.challenge_year !== ctx.year) {
      throw new AppError('NOT_ACTIVE', 409, 'Your challenge status changed. Reload the page.');
    }
    if (ctx.phase !== 'ACTIVE') {
      throw new AppError('NO_ACTIVE_CHALLENGE', 409, 'The challenge is not accepting training right now.');
    }
    if (user.calibrated_at === null) {
      throw new AppError('NOT_CALIBRATED', 409, 'Finish camera calibration before your first set.');
    }

    const progress = await ensureProgressRow(tx, userId, ctx, now);
    if (progress.status === 'COMPLETED' || progress.completed_repetitions >= progress.target) {
      await run(tx, `UPDATE users SET challenge_status = 'DAY_COMPLETED', last_successful_day = ?, updated_at = ? WHERE id = ?`, [
        ctx.day,
        now,
        userId,
      ]);
      throw new AppError('ALREADY_COMPLETED', 409, "Today's target is already complete.");
    }

    const sessionId = crypto.randomUUID();
    await run(
      tx,
      `INSERT INTO training_sessions (
         id, user_id, challenge_year, challenge_day, target_at_start, repetitions,
         started_at, completed_at, deadline, status, verification_status, metadata
       ) VALUES (?, ?, ?, ?, ?, 0, ?, NULL, ?, 'IN_PROGRESS', 'PENDING', NULL)`,
      [sessionId, userId, ctx.year, ctx.day, ctx.target, now, ctx.deadlineAt],
    );

    await audit(tx, {
      userId,
      type: 'training.started',
      detail: { sessionId, year: ctx.year, day: ctx.day, startedAt: now, deadlineAt: ctx.deadlineAt },
      ipHash,
      now,
    });

    return {
      sessionId,
      startedAt: now,
      deadlineAt: ctx.deadlineAt,
      serverNow: now,
      target: ctx.target,
      completed: progress.completed_repetitions,
      remaining: Math.max(0, progress.target - progress.completed_repetitions),
      challengeDay: ctx.day,
      challengeYear: ctx.year,
    };
  });
}

function buildResult(
  outcome: TrainingResultDTO['outcome'],
  accepted: boolean,
  message: string,
  repetitions: number,
  progress: ProgressRow | null,
  session: TrainingSessionRow,
  user: UserRow | null,
  now: number,
): TrainingResultDTO {
  return {
    outcome,
    accepted,
    message,
    repetitions,
    serverNow: now,
    progress: progress
      ? progressToDTO(progress)
      : syntheticProgress(session.challenge_day, session.target_at_start, outcome === 'EXPIRED' ? 'MISSED' : 'PENDING'),
    user: user
      ? {
          status: user.challenge_status,
          lastSuccessfulDay: user.last_successful_day,
          totalPushups: user.total_pushups,
          streakBest: user.streak_best,
        }
      : null,
  };
}

/**
 * Submit the repetitions counted in one training session. Safe to retry:
 * a session is applied at most once because its row moves out of IN_PROGRESS
 * inside the same write transaction that updates progress.
 */
export async function submitTraining(
  db: Client,
  userId: string,
  rawInput: unknown,
  now: number,
  ipHash?: string,
): Promise<TrainingResultDTO> {
  const input = parseInput(submitTrainingSchema, rawInput);
  await ensureChallengeState(db, now);

  return withWriteTx(db, async (tx) => {
    const session = await one<TrainingSessionRow>(tx, 'SELECT * FROM training_sessions WHERE id = ?', [input.sessionId]);
    if (!session || session.user_id !== userId) {
      throw new AppError('SESSION_NOT_FOUND', 404, 'Training set not found.');
    }

    const ctx = challengeAt(now);
    let user = await one<UserRow>(tx, 'SELECT * FROM users WHERE id = ?', [userId]);
    const progressRow = await getProgressRow(tx, userId, session.challenge_year, session.challenge_day);

    if (session.status === 'COMPLETED') {
      return buildResult('DUPLICATE', true, 'This set was already confirmed. Nothing was counted twice.', session.repetitions, progressRow, session, user, now);
    }
    if (session.status !== 'IN_PROGRESS') {
      const outcome: TrainingResultDTO['outcome'] =
        session.status === 'EXPIRED' ? 'EXPIRED' : session.status === 'CANCELLED' ? 'CANCELLED' : 'REJECTED';
      const message =
        outcome === 'EXPIRED'
          ? 'This set expired before it was confirmed. Its reps were not counted.'
          : outcome === 'CANCELLED'
            ? 'This set was discarded.'
            : 'This set was rejected and its reps were not counted.';
      return buildResult(outcome, false, message, 0, progressRow, session, user, now);
    }

    // Deadline and challenge state are decided only from server time.
    if (
      now >= session.deadline ||
      !user ||
      user.challenge_year !== session.challenge_year ||
      user.challenge_status === 'ELIMINATED' ||
      session.challenge_year !== ctx.year ||
      session.challenge_day !== ctx.day
    ) {
      await run(
        tx,
        `UPDATE training_sessions SET status = 'EXPIRED', verification_status = 'REJECTED', completed_at = ?, metadata = ?, repetitions = 0 WHERE id = ?`,
        [now, JSON.stringify({ reason: 'deadline_passed', claimed: input.repetitions, submittedAt: now }), session.id],
      );
      await audit(tx, {
        userId,
        type: 'training.expired',
        detail: { sessionId: session.id, claimedReps: input.repetitions, deadline: session.deadline, submittedAt: now },
        ipHash,
        now,
      });
      return buildResult(
        'EXPIRED',
        false,
        'The deadline passed before this set reached the server. These repetitions were not counted.',
        0,
        progressRow,
        session,
        user,
        now,
      );
    }

    // Ensure a progress row exists (guards against partial legacy data).
    const progress = progressRow ?? (await ensureProgressRow(tx, userId, { ...ctx, day: session.challenge_day, target: session.target_at_start }, now));
    const remaining = Math.max(0, progress.target - progress.completed_repetitions);

    if (remaining <= 0) {
      await run(
        tx,
        `UPDATE training_sessions SET status = 'REJECTED', verification_status = 'REJECTED', completed_at = ?, metadata = ? WHERE id = ?`,
        [now, JSON.stringify({ reason: 'already_completed', claimed: input.repetitions, submittedAt: now }), session.id],
      );
      return buildResult(
        'ALREADY_COMPLETED',
        false,
        "Today's target is already complete. Nothing was added.",
        0,
        progress,
        session,
        user,
        now,
      );
    }

    if (input.repetitions === 0) {
      await run(
        tx,
        `UPDATE training_sessions SET status = 'CANCELLED', verification_status = 'REJECTED', completed_at = ?, metadata = ?, repetitions = 0 WHERE id = ?`,
        [now, JSON.stringify({ reason: 'discarded_by_user', submittedAt: now }), session.id],
      );
      await audit(tx, {
        userId,
        type: 'training.discarded',
        detail: { sessionId: session.id },
        ipHash,
        now,
      });
      return buildResult('CANCELLED', false, 'Set discarded. No repetitions were added.', 0, progress, session, user, now);
    }

    const check = validateSubmission({
      repetitions: input.repetitions,
      repDurationsMs: input.repDurationsMs,
      serverElapsedMs: now - session.started_at,
      remaining,
      target: progress.target,
    });

    if (!check.ok) {
      await run(
        tx,
        `UPDATE training_sessions SET status = 'REJECTED', verification_status = 'REJECTED', completed_at = ?, metadata = ?, repetitions = 0 WHERE id = ?`,
        [
          now,
          JSON.stringify({
            reason: check.code,
            message: check.reason,
            claimed: input.repetitions,
            serverElapsedMs: now - session.started_at,
            submittedAt: now,
          }),
          session.id,
        ],
      );
      await audit(tx, {
        userId,
        type: 'training.rejected',
        detail: { sessionId: session.id, code: check.code, claimedReps: input.repetitions, serverElapsedMs: now - session.started_at },
        ipHash,
        now,
      });
      return buildResult(
        'REJECTED',
        false,
        check.reason ?? 'The set could not be verified and was not counted.',
        0,
        progress,
        session,
        user,
        now,
      );
    }

    const acceptedReps = input.repetitions;
    const newCompleted = progress.completed_repetitions + acceptedReps;
    const reached = newCompleted >= progress.target;
    const wonYear = reached && session.challenge_day === daysInYear(session.challenge_year);

    await run(
      tx,
      `UPDATE daily_progress
       SET completed_repetitions = ?, status = ?, completed_at = ?, updated_at = ?
       WHERE id = ?`,
      [newCompleted, reached ? 'COMPLETED' : 'PENDING', reached ? now : null, now, progress.id],
    );

    await run(
      tx,
      `UPDATE training_sessions
       SET status = 'COMPLETED', verification_status = 'VERIFIED', repetitions = ?, completed_at = ?, metadata = ?
       WHERE id = ? AND status = 'IN_PROGRESS'`,
      [
        acceptedReps,
        now,
        JSON.stringify({
          repDurationsMs: input.repDurationsMs,
          serverElapsedMs: now - session.started_at,
          timezone: 'Etc/GMT-1',
          submittedAt: now,
        }),
        session.id,
      ],
    );

    let newBest = user.streak_best;
    if (reached) {
      const completedSet = await getCompletedDaySet(tx, userId, session.challenge_year);
      completedSet.add(session.challenge_day);
      newBest = Math.max(newBest, currentStreakFromSet(completedSet, session.challenge_day, 'DAY_COMPLETED'));
    }

    await run(
      tx,
      `UPDATE users
       SET total_pushups = total_pushups + ?,
           last_successful_day = CASE WHEN ? = 1 THEN ? ELSE last_successful_day END,
           challenge_status = CASE WHEN ? = 1 THEN CASE WHEN ? = 1 THEN 'WINNER' ELSE 'DAY_COMPLETED' END ELSE 'ACTIVE' END,
           streak_best = ?, updated_at = ?
       WHERE id = ?`,
      [acceptedReps, reached ? 1 : 0, session.challenge_day, reached ? 1 : 0, wonYear ? 1 : 0, newBest, now, userId],
    );

    await audit(tx, {
      userId,
      type: 'training.accepted',
      detail: {
        sessionId: session.id,
        repetitions: acceptedReps,
        year: session.challenge_year,
        day: session.challenge_day,
        completedAfter: newCompleted,
        target: progress.target,
        dayCompleted: reached,
        wonYear,
        serverElapsedMs: now - session.started_at,
      },
      ipHash,
      now,
    });

    const updatedProgress = { ...progress, completed_repetitions: newCompleted, status: reached ? ('COMPLETED' as const) : ('PENDING' as const), completed_at: reached ? now : null };
    user = await one<UserRow>(tx, 'SELECT * FROM users WHERE id = ?', [userId]);

    return buildResult(
      'ACCEPTED',
      true,
      wonYear
        ? 'Year complete. Every day of the challenge is confirmed.'
        : reached
          ? 'Day complete. All repetitions are confirmed.'
          : `${acceptedReps} ${acceptedReps === 1 ? 'rep' : 'reps'} confirmed. ${Math.max(0, progress.target - newCompleted)} left today.`,
      acceptedReps,
      updatedProgress,
      session,
      user,
      now,
    );
  });
}
