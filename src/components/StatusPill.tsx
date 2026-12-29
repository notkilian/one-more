import type { ParticipantStatus } from '@/lib/challenge';

const STYLES: Record<ParticipantStatus, { label: string; className: string; dot: string }> = {
  ACTIVE: {
    label: 'ACTIVE',
    className: 'border-cobalt/40 bg-cobalt/10 text-[#b9c5ff]',
    dot: 'bg-cobalt',
  },
  DAY_COMPLETED: {
    label: 'DAY COMPLETED',
    className: 'border-turf/40 bg-turf/10 text-[#8cebb8]',
    dot: 'bg-turf',
  },
  ELIMINATED: {
    label: 'ELIMINATED',
    className: 'border-danger/40 bg-danger/10 text-[#ffaaa4]',
    dot: 'bg-danger',
  },
  WINNER: {
    label: 'WINNER',
    className: 'border-amber/40 bg-amber/10 text-amber',
    dot: 'bg-amber',
  },
};

export function StatusPill({
  status,
  label,
  className = '',
}: {
  status: ParticipantStatus;
  label?: string;
  className?: string;
}) {
  const style = STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 font-display text-[0.95rem] font-bold uppercase leading-none tracking-[0.1em] ${style.className} ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      {label ?? style.label}
    </span>
  );
}
