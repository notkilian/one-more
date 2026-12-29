import { NextResponse } from 'next/server';
import { CHALLENGE_TIMEZONE, challengeAt } from '@/lib/challenge';
import { serverNow } from '@/lib/server/time';

export const dynamic = 'force-dynamic';

export async function GET() {
  const now = serverNow();
  const ctx = challengeAt(now);
  return NextResponse.json(
    {
      now,
      timezone: CHALLENGE_TIMEZONE,
      challenge: {
        year: ctx.year,
        phase: ctx.phase,
        day: ctx.day,
        target: ctx.target,
        daysInYear: ctx.daysInYear,
        deadlineAt: ctx.deadlineAt,
        nextTarget: ctx.nextTarget,
      },
    },
    { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } },
  );
}
