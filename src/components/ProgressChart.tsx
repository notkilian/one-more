import { formatNumber } from '@/lib/challenge';
import type { ProfileData } from '@/lib/types';

function compact(value: number): string {
  if (value >= 1000) {
    const short = value / 1000;
    return `${short >= 10 ? short.toFixed(1) : short.toFixed(2)}k`;
  }
  return String(Math.round(value));
}

function ChartSvg({
  chart,
  daysInYear,
  year,
  ownerName,
  compactMode,
}: {
  chart: ProfileData['chart'];
  daysInYear: number;
  year: number;
  ownerName: string;
  compactMode: boolean;
}) {
  const W = compactMode ? 420 : 760;
  const H = compactMode ? 286 : 280;
  const padL = compactMode ? 38 : 52;
  const padR = compactMode ? 10 : 18;
  const padT = 16;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const axisFont = compactMode ? 15 : 12.5;
  const tickFont = compactMode ? 15 : 12.5;
  const max = chart.plan[daysInYear - 1] ?? 1;
  const x = (day: number) => padL + ((day - 1) / Math.max(1, daysInYear - 1)) * plotW;
  const y = (value: number) => padT + plotH - (Math.max(0, value) / max) * plotH;
  const gradientId = compactMode ? 'progress-area-compact' : 'progress-area-wide';

  const planPath = chart.plan
    .slice(0, daysInYear)
    .map((value, index) => `${index === 0 ? 'M' : 'L'} ${x(index + 1).toFixed(2)} ${y(value).toFixed(2)}`)
    .join(' ');

  const activeLimit = Math.max(0, Math.min(daysInYear, chart.lastActiveDay));
  const actualPoints: Array<{ day: number; value: number }> = [];
  for (let day = 1; day <= activeLimit; day++) {
    const value = chart.actual[day - 1];
    if (value == null) break;
    actualPoints.push({ day, value });
  }
  const actualPath = actualPoints
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(point.day).toFixed(2)} ${y(point.value).toFixed(2)}`)
    .join(' ');
  const lastPoint = actualPoints[actualPoints.length - 1] ?? null;
  const firstPoint = actualPoints[0] ?? null;
  const areaPath =
    actualPoints.length > 1 && firstPoint && lastPoint
      ? `${actualPath} L ${x(lastPoint.day).toFixed(2)} ${y(0).toFixed(2)} L ${x(firstPoint.day).toFixed(2)} ${y(0).toFixed(2)} Z`
      : '';

  const isLeap = daysInYear === 366;
  const monthStarts = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334].map(
    (offset, month) => offset + (isLeap && month >= 2 ? 1 : 0) + 1,
  );
  const tickMonths = compactMode ? [0, 3, 6, 9, 11] : [0, 2, 4, 6, 8, 10, 11];
  const ticks = tickMonths.map((month) => ({
    day: month === 11 ? daysInYear : monthStarts[month],
    label: ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][month],
    anchor: month === 0 ? ('start' as const) : month === 11 ? ('end' as const) : ('middle' as const),
  }));

  const actualTotal = lastPoint?.value ?? 0;
  const planToDate = chart.plan[Math.max(1, activeLimit) - 1] ?? 0;
  const dueToday = planToDate;
  const yTicks = compactMode ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1];

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="block w-full"
      role="img"
      aria-label={`Cumulative push-ups in ${year} for ${ownerName}: ${formatNumber(actualTotal)} completed so far against a full-year plan of ${formatNumber(max)}. Plan to date would be ${formatNumber(planToDate)}.`}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#35d07f" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#35d07f" stopOpacity="0" />
        </linearGradient>
      </defs>

      {yTicks.map((step) => {
        const lineY = padT + plotH - plotH * step;
        return (
          <g key={step}>
            <line
              x1={padL}
              x2={W - padR}
              y1={lineY}
              y2={lineY}
              stroke="#1c2530"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
            <text
              x={padL - (compactMode ? 6 : 8)}
              y={lineY + axisFont * 0.34}
              textAnchor="end"
              fill="#8d99a7"
              fontSize={axisFont}
              fontFamily="Barlow Condensed, Arial Narrow, sans-serif"
              fontWeight="600"
              letterSpacing="0.03em"
            >
              {compact(max * step)}
            </text>
          </g>
        );
      })}

      {ticks.map((tick) => (
        <text
          key={tick.label}
          x={x(tick.day)}
          y={H - 10}
          textAnchor={tick.anchor}
          fill="#8d99a7"
          fontSize={tickFont}
          fontFamily="Barlow Condensed, Arial Narrow, sans-serif"
          fontWeight="600"
          letterSpacing="0.06em"
        >
          {tick.label}
        </text>
      ))}

      <path
        d={planPath}
        fill="none"
        stroke="#6b8afd"
        strokeOpacity="0.72"
        strokeWidth={compactMode ? 2 : 1.7}
        strokeDasharray="5 6"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />

      {areaPath ? <path d={areaPath} fill={`url(#${gradientId})`} /> : null}

      {actualPoints.length > 1 ? (
        <path
          d={actualPath}
          fill="none"
          stroke="#35d07f"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ) : null}

      {lastPoint ? (
        <g>
          <circle cx={x(lastPoint.day)} cy={y(lastPoint.value)} r="10" fill="#35d07f" opacity="0.16" />
          <circle cx={x(lastPoint.day)} cy={y(lastPoint.value)} r="4.2" fill="#35d07f" stroke="#10141a" strokeWidth="2" />
        </g>
      ) : null}

      {activeLimit > 0 && dueToday > 0 ? (
        <line
          x1={x(Math.min(activeLimit, daysInYear))}
          x2={x(Math.min(activeLimit, daysInYear))}
          y1={padT}
          y2={padT + plotH}
          stroke="#ffb020"
          strokeOpacity="0.55"
          strokeWidth="1.2"
          strokeDasharray="3 4"
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
    </svg>
  );
}

export function ProgressChart({
  chart,
  daysInYear,
  year,
  ownerName,
}: {
  chart: ProfileData['chart'];
  daysInYear: number;
  year: number;
  ownerName: string;
}) {
  return (
    <>
      <div className="chart-compact">
        <ChartSvg chart={chart} daysInYear={daysInYear} year={year} ownerName={ownerName} compactMode />
      </div>
      <div className="chart-wide">
        <ChartSvg chart={chart} daysInYear={daysInYear} year={year} ownerName={ownerName} compactMode={false} />
      </div>
    </>
  );
}
