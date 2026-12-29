/**
 * Server-side plausibility checks for submitted training results.
 * Camera output runs in the browser, so these checks bound what a single
 * session can claim based on server time and the physical rhythm of reps.
 */

export const MIN_REP_DURATION_MS = 650;
export const MAX_REP_DURATION_MS = 15_000;
/** Client-reported rep durations must fit inside the server-observed window. */
export const DURATION_TOLERANCE_MS = 1_500;

export interface SubmissionInput {
  repetitions: number;
  repDurationsMs: number[];
  serverElapsedMs: number;
  remaining: number;
  target: number;
}

export interface SubmissionCheck {
  ok: boolean;
  code?:
    | 'INVALID_COUNT'
    | 'TARGET_EXCEEDED'
    | 'MISSING_METADATA'
    | 'BAD_DURATION'
    | 'DURATION_MISMATCH'
    | 'TOO_FAST';
  reason?: string;
}

export function validateSubmission(input: SubmissionInput): SubmissionCheck {
  const { repetitions, repDurationsMs, serverElapsedMs, remaining, target } = input;

  if (!Number.isInteger(repetitions) || repetitions < 0) {
    return { ok: false, code: 'INVALID_COUNT', reason: 'Repetition count must be a non-negative integer.' };
  }
  if (repetitions > remaining) {
    return {
      ok: false,
      code: 'TARGET_EXCEEDED',
      reason: `Only ${remaining} repetitions remain for today's target of ${target}.`,
    };
  }
  if (repetitions === 0) {
    return { ok: true };
  }
  if (!Array.isArray(repDurationsMs) || repDurationsMs.length !== repetitions) {
    return {
      ok: false,
      code: 'MISSING_METADATA',
      reason: 'Every repetition needs timing metadata.',
    };
  }

  let total = 0;
  for (const raw of repDurationsMs) {
    const duration = Number(raw);
    if (!Number.isFinite(duration) || duration < MIN_REP_DURATION_MS || duration > MAX_REP_DURATION_MS) {
      return {
        ok: false,
        code: 'BAD_DURATION',
        reason: 'A repetition duration is outside the plausible range.',
      };
    }
    total += duration;
  }

  const elapsed = Math.max(0, Number(serverElapsedMs) || 0);
  if (total > elapsed + DURATION_TOLERANCE_MS) {
    return {
      ok: false,
      code: 'DURATION_MISMATCH',
      reason: 'Reported repetitions do not fit into the session time measured by the server.',
    };
  }

  // A small allowance covers the first rep starting right after the session
  // opens and network latency on the first frame.
  const maxPossible = Math.floor(elapsed / MIN_REP_DURATION_MS) + 1;
  if (repetitions > maxPossible) {
    return {
      ok: false,
      code: 'TOO_FAST',
      reason: 'That many repetitions in so little time is not physically plausible.',
    };
  }

  return { ok: true };
}
