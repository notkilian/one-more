import { describe, expect, it } from 'vitest';
import { validateSubmission } from '@/lib/plausibility';

describe('training plausibility checks', () => {
  const base = { remaining: 10, target: 28, serverElapsedMs: 10_000 };

  it('accepts a plausible set', () => {
    expect(validateSubmission({ ...base, repetitions: 3, repDurationsMs: [1200, 1100, 1300] }).ok).toBe(true);
  });

  it('accepts an empty set for cancellation', () => {
    expect(validateSubmission({ ...base, repetitions: 0, repDurationsMs: [] }).ok).toBe(true);
  });

  it('rejects counts above the remaining target', () => {
    const result = validateSubmission({ ...base, repetitions: 11, repDurationsMs: Array(11).fill(800) });
    expect(result.ok).toBe(false);
    expect(result.code).toBe('TARGET_EXCEEDED');
  });

  it('rejects non-integer or negative counts', () => {
    expect(validateSubmission({ ...base, repetitions: 1.5, repDurationsMs: [800] }).code).toBe('INVALID_COUNT');
    expect(validateSubmission({ ...base, repetitions: -1, repDurationsMs: [] }).code).toBe('INVALID_COUNT');
  });

  it('requires one timing entry per repetition', () => {
    expect(validateSubmission({ ...base, repetitions: 2, repDurationsMs: [800] }).code).toBe('MISSING_METADATA');
    expect(validateSubmission({ ...base, repetitions: 1, repDurationsMs: [] }).code).toBe('MISSING_METADATA');
  });

  it('rejects impossible rep durations', () => {
    expect(validateSubmission({ ...base, repetitions: 1, repDurationsMs: [200] }).code).toBe('BAD_DURATION');
    expect(validateSubmission({ ...base, repetitions: 1, repDurationsMs: [20_000] }).code).toBe('BAD_DURATION');
    expect(validateSubmission({ ...base, repetitions: 1, repDurationsMs: [Number.NaN] }).code).toBe('BAD_DURATION');
  });

  it('rejects metadata that does not fit the server-measured session window', () => {
    const result = validateSubmission({
      ...base,
      serverElapsedMs: 2500,
      repetitions: 3,
      repDurationsMs: [1500, 1500, 1500],
    });
    expect(result.ok).toBe(false);
    expect(result.code).toBe('DURATION_MISMATCH');
  });

  it('rejects too many reps in too little server time', () => {
    const result = validateSubmission({
      ...base,
      serverElapsedMs: 1800,
      repetitions: 4,
      repDurationsMs: [700, 700, 700, 700],
    });
    expect(result.ok).toBe(false);
    expect(result.code).toBe('TOO_FAST');
  });

  it('allows a queued offline set that reconnects before the deadline', () => {
    expect(
      validateSubmission({ ...base, serverElapsedMs: 35_000, repetitions: 5, repDurationsMs: [2500, 2400, 2600, 2300, 2500] }).ok,
    ).toBe(true);
  });
});
