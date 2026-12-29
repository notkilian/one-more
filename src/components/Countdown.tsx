'use client';

import { useEffect, useRef } from 'react';
import { formatCountdown } from '@/lib/challenge';
import { useServerClock } from '@/lib/client/useServerClock';

export function CountdownDisplay({
  ms,
  className = '',
  tone = 'amber',
}: {
  ms: number | null;
  className?: string;
  tone?: 'amber' | 'chalk' | 'danger' | 'turf';
}) {
  const text = ms == null ? '--:--:--' : formatCountdown(ms);
  const [hours, minutes, seconds] = text.split(':');
  const toneClass =
    tone === 'chalk' ? 'text-chalk' : tone === 'danger' ? 'text-danger' : tone === 'turf' ? 'text-turf' : 'text-amber';
  const colonClass =
    tone === 'chalk' ? 'text-muted' : tone === 'danger' ? 'text-danger/70' : tone === 'turf' ? 'text-turf/70' : 'text-amber/70';

  let ariaLabel = 'Waiting for the server clock';
  if (ms != null) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    ariaLabel = `${h} hours, ${m} minutes, ${s} seconds remaining`;
  }

  return (
    <span
      role="timer"
      aria-label={ariaLabel}
      className={`inline-flex items-baseline whitespace-nowrap font-display font-extrabold leading-none tracking-[0.01em] tabular-nums ${toneClass} ${className}`}
    >
      <span>{hours}</span>
      <span className={`mx-[0.06em] ${colonClass}`}>:</span>
      <span>{minutes}</span>
      <span className={`mx-[0.06em] ${colonClass}`}>:</span>
      <span>{seconds}</span>
    </span>
  );
}

export function CountdownClock({
  deadlineAt,
  initialServerNow,
  onElapsed,
  className = '',
  tone = 'amber',
}: {
  deadlineAt: number;
  initialServerNow: number;
  onElapsed?: () => void;
  className?: string;
  tone?: 'amber' | 'chalk' | 'danger' | 'turf';
}) {
  const clock = useServerClock(initialServerNow);
  const remaining = clock.now == null ? null : Math.max(0, deadlineAt - clock.now);
  const firedRef = useRef(false);

  useEffect(() => {
    firedRef.current = false;
  }, [deadlineAt]);

  useEffect(() => {
    if (remaining === 0 && !firedRef.current) {
      firedRef.current = true;
      onElapsed?.();
    }
  }, [remaining, onElapsed]);

  return <CountdownDisplay ms={remaining} tone={tone} className={className} />;
}
