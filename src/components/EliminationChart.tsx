const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function EliminationChart({
  distribution,
  daysInYear,
  currentDay,
  year,
}: {
  distribution: Array<{ day: number; count: number }>;
  daysInYear: number;
  currentDay: number;
  year: number;
}) {
  const yearStart = Date.UTC(year, 0, 1);
  const months = MONTH_LABELS.map((label, month) => ({
    label,
    day: Math.round((Date.UTC(year, month, 1) - yearStart) / 86_400_000) + 1,
  }));
  const width = daysInYear * 2;
  const chartHeight = 86;
  const top = 8;
  const baseY = top + chartHeight;
  const height = baseY + 30;
  const max = distribution.reduce((best, entry) => Math.max(best, entry.count), 0);
  const total = distribution.reduce((sum, entry) => sum + entry.count, 0);
  const peak = distribution.reduce(
    (best, entry) => (entry.count > best.count ? entry : best),
    { day: 1, count: 0 },
  );

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="block w-full"
      role="img"
      aria-label={`Eliminations by challenge day in ${year}. ${total} eliminated in total${
        peak.count > 0 ? `, highest on day ${peak.day} with ${peak.count}` : ''
      }.`}
    >
      <defs>
        <linearGradient id="elim-bar" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ff7a72" />
          <stop offset="100%" stopColor="#ff5b52" stopOpacity="0.72" />
        </linearGradient>
      </defs>

      {[0.25, 0.5, 0.75, 1].map((step) => {
        const y = baseY - chartHeight * step;
        return (
          <line
            key={step}
            x1="0"
            x2={width}
            y1={y}
            y2={y}
            stroke="#1c2530"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
        );
      })}

      {distribution.map((entry, index) => {
        const barHeight = max > 0 ? (entry.count / max) * (chartHeight - 4) : 0;
        const x = index * 2;
        return (
          <g key={entry.day}>
            <rect
              x={x + 0.35}
              y={entry.count > 0 ? baseY - barHeight : baseY - 2}
              width="1.3"
              height={entry.count > 0 ? Math.max(2.5, barHeight) : 2}
              fill={entry.count > 0 ? 'url(#elim-bar)' : '#222b35'}
              shapeRendering="crispEdges"
            />
            <title>{`Day ${entry.day}: ${entry.count} eliminated`}</title>
          </g>
        );
      })}

      {currentDay >= 1 && currentDay <= daysInYear ? (
        <line
          x1={Math.min(width, (currentDay - 1) * 2 + 1)}
          x2={Math.min(width, (currentDay - 1) * 2 + 1)}
          y1={top - 4}
          y2={baseY}
          stroke="#ffb020"
          strokeWidth="1.5"
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
        />
      ) : null}

      <line x1="0" x2={width} y1={baseY} y2={baseY} stroke="#344150" strokeWidth="1" vectorEffect="non-scaling-stroke" />

      {months.map((month) => (
        <text
          key={month.label}
          x={Math.min(width - 2, (month.day - 1) * 2)}
          y={height - 12}
          textAnchor="start"
          fill="#8d99a7"
          fontSize="12"
          fontFamily="Barlow Condensed, Arial Narrow, sans-serif"
          fontWeight="600"
          letterSpacing="0.08em"
        >
          {month.label.toUpperCase()}
        </text>
      ))}
    </svg>
  );
}
