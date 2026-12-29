import { avatarInitials, parseAvatar } from '@/lib/avatars';

const PATTERN_CONTENT: Record<string, React.ReactNode> = {
  solid: null,
  lanes: (
    <>
      <path d="M-8 50 74 18" stroke="currentColor" strokeWidth="10" opacity="0.2" />
      <path d="M-8 64 74 32" stroke="currentColor" strokeWidth="4" opacity="0.24" />
    </>
  ),
  arc: (
    <>
      <circle cx="58" cy="6" r="30" fill="none" stroke="currentColor" strokeWidth="10" opacity="0.2" />
      <circle cx="58" cy="6" r="17" fill="none" stroke="currentColor" strokeWidth="3" opacity="0.2" />
    </>
  ),
  steps: (
    <g fill="currentColor" opacity="0.22">
      <rect x="40" y="46" width="7" height="18" rx="1" />
      <rect x="49" y="37" width="7" height="27" rx="1" />
      <rect x="58" y="27" width="7" height="37" rx="1" />
      <rect x="67" y="17" width="7" height="47" rx="1" />
    </g>
  ),
  grid: (
    <g fill="currentColor" opacity="0.18">
      <rect x="38" y="6" width="9" height="9" rx="1.5" />
      <rect x="49" y="6" width="9" height="9" rx="1.5" />
      <rect x="49" y="17" width="9" height="9" rx="1.5" />
      <rect x="6" y="46" width="9" height="9" rx="1.5" />
      <rect x="17" y="46" width="9" height="9" rx="1.5" />
      <rect x="17" y="35" width="9" height="9" rx="1.5" />
    </g>
  ),
  dots: (
    <g fill="currentColor" opacity="0.22">
      <circle cx="47" cy="11" r="3.4" />
      <circle cx="57" cy="11" r="3.4" />
      <circle cx="52" cy="20" r="3.4" />
      <circle cx="12" cy="52" r="3.4" />
      <circle cx="22" cy="52" r="3.4" />
      <circle cx="17" cy="43" r="3.4" />
    </g>
  ),
};

export interface AvatarProps {
  avatar: string;
  name: string;
  size?: number;
  className?: string;
  title?: string;
}

export function Avatar({ avatar, name, size = 48, className = '', title }: AvatarProps) {
  const { color, pattern } = parseAvatar(avatar);
  const initials = avatarInitials(name);
  const fontSize = initials.length > 1 ? 29 : 36;
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[30%] ${className}`}
      style={{ width: size, height: size, backgroundColor: color.hex }}
      title={title ?? `${name}'s avatar`}
    >
      <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
        <rect width="64" height="64" fill={color.hex} />
        <g style={{ color: color.ink }}>{PATTERN_CONTENT[pattern]}</g>
        <text
          x="32"
          y={initials.length > 1 ? 42.5 : 43.5}
          textAnchor="middle"
          fill={color.ink}
          style={{ fontFamily: '"Barlow Condensed", "Arial Narrow", sans-serif', fontWeight: 900 }}
          fontSize={fontSize}
          letterSpacing="0.01em"
        >
          {initials}
        </text>
      </svg>
    </span>
  );
}
