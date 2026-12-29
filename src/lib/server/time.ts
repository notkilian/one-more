/**
 * Trusted server time. In production and normal development this is always
 * the system clock. An optional offset is honoured only when both
 * NODE_ENV !== 'production' and ONEMORE_ALLOW_TEST_CLOCK=1 are set, which lets
 * tests and demos exercise mid-challenge states without touching the UI.
 */
export function serverNow(): number {
  if (
    process.env.NODE_ENV !== 'production' &&
    process.env.ONEMORE_ALLOW_TEST_CLOCK === '1' &&
    process.env.ONEMORE_TEST_CLOCK_OFFSET_MS
  ) {
    const offset = Number(process.env.ONEMORE_TEST_CLOCK_OFFSET_MS);
    if (Number.isFinite(offset)) return Date.now() + offset;
  }
  return Date.now();
}
