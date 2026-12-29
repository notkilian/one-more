import { formatNumber } from '@/lib/challenge';

export interface RingDialProps {
  completed: number;
  target: number;
  variant?: 'active' | 'done' | 'eliminated' | 'winner';
  now?: number | null;
  dayStartAt?: number;
  deadlineAt?: number;
  size?: number;
  className?: string;
}

export function RingDial({
  completed,
  target,
  variant = 'active',
  now,
  dayStartAt,
  deadlineAt,
  size = 340,
  className = '',
}: RingDialProps) {
  const progress = target > 0 ? Math.max(0, Math.min(1, completed / target)) : 0;
  const rInner = 122;
  const cInner = 2 * Math.PI * rInner;
  const rOuter = 148;
  const cOuter = 2 * Math.PI * rOuter;

  let timeRemainingFraction = 1;
  if (now != null && dayStartAt != null && deadlineAt != null && deadlineAt > dayStartAt) {
    timeRemainingFraction = Math.max(0, Math.min(1, (deadlineAt - now) / (deadlineAt - dayStartAt)));
  }

  const color =
    variant === 'done' || variant === 'winner'
      ? 'var(--color-turf)'
      : variant === 'eliminated'
        ? 'var(--color-danger)'
        : 'var(--color-cobalt)';

  const displayCompleted = formatNumber(Math.max(0, completed));
  const fontSize = displayCompleted.length >= 4 ? 82 : displayCompleted.length === 3 ? 104 : 128;
  const label = `${formatNumber(completed)} of ${formatNumber(target)} push-ups completed`;

  return (
    <div
      className={`relative mx-auto aspect-square w-full ${className}`}
      style={{ maxWidth: size }}
      role="img"
      aria-label={label}
    >
      <svg viewBox="0 0 320 320" className="h-full w-full" aria-hidden="true">
        {/* Time remaining: thin outer arc */}
        {now != null && dayStartAt != null && deadlineAt != null ? (
          <>
            <circle cx="160" cy="160" r={rOuter} fill="none" stroke="#1b232d" strokeWidth="2.5" />
            <circle
              cx="160"
              cy="160"
              r={rOuter}
              fill="none"
              stroke="var(--color-amber)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={cOuter}
              strokeDashoffset={cOuter * (1 - timeRemainingFraction)}
              transform="rotate(-90 160 160)"
              style={{ transition: 'stroke-dashoffset 0.5s linear' }}
            />
          </>
        ) : null}

        {/* Repetition progress: thick inner arc */}
        <circle cx="160" cy="160" r={rInner} fill="none" stroke="#1e2731" strokeWidth="16" />
        <circle
          cx="160"
          cy="160"
          r={rInner}
          fill="none"
          stroke={color}
          strokeWidth="16"
          strokeLinecap="round"
          strokeDasharray={cInner}
          strokeDashoffset={cInner * (1 - progress)}
          transform="rotate(-90 160 160)"
          style={{ transition: 'stroke-dashoffset 0.6s cubic-bezier(0.2, 0.8, 0.2, 1)' }}
        />

        {/* A small register mark at the top gives the dial a stopwatch feel */}
        <circle cx="160" cy="33" r="3.5" fill={color} />

        <text
          x="160"
          y={displayCompleted.length >= 4 ? 188 : displayCompleted.length === 3 ? 196 : 200}
          textAnchor="middle"
          fill="var(--color-chalk)"
          style={{ fontFamily: '"Barlow Condensed", "Arial Narrow", sans-serif', fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}
          fontSize={fontSize}
          letterSpacing="-0.005em"
        >
          {displayCompleted}
        </text>
        <text
          x="160"
          y={displayCompleted.length >= 3 ? 230 : 232}
          textAnchor="middle"
          fill="var(--color-muted)"
          style={{ fontFamily: '"Instrument Sans Variable", "Instrument Sans", sans-serif', fontWeight: 500 }}
          fontSize="15"
        >
          of {formatNumber(target)} push-ups
        </text>
      </svg>
    </div>
  );
}
