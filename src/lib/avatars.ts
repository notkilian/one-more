/**
 * Avatars are built in the app: a colour, a geometric kit pattern and the
 * initials of the display name. Stored as "colour:pattern"; no image hosting
 * or uploads are needed.
 */

export const AVATAR_COLORS = [
  { id: 'cobalt', hex: '#5B7CFA', ink: '#08101F' },
  { id: 'amber', hex: '#FFB020', ink: '#211502' },
  { id: 'turf', hex: '#35D07F', ink: '#052013' },
  { id: 'coral', hex: '#FF6B57', ink: '#250B07' },
  { id: 'chalk', hex: '#E9E6DE', ink: '#101319' },
  { id: 'steel', hex: '#8FA3B8', ink: '#0D141C' },
  { id: 'plum', hex: '#B58CFF', ink: '#160B2A' },
  { id: 'teal', hex: '#2FC7C0', ink: '#04201E' },
] as const;

export const AVATAR_PATTERNS = [
  { id: 'solid', label: 'Solid' },
  { id: 'lanes', label: 'Lanes' },
  { id: 'arc', label: 'Arc' },
  { id: 'steps', label: 'Steps' },
  { id: 'grid', label: 'Grid' },
  { id: 'dots', label: 'Dots' },
] as const;

export type AvatarColorId = (typeof AVATAR_COLORS)[number]['id'];
export type AvatarPatternId = (typeof AVATAR_PATTERNS)[number]['id'];
export type AvatarValue = `${AvatarColorId}:${AvatarPatternId}`;

const COLOR_IDS = new Set<string>(AVATAR_COLORS.map((c) => c.id));
const PATTERN_IDS = new Set<string>(AVATAR_PATTERNS.map((p) => p.id));

export const DEFAULT_AVATAR: AvatarValue = 'cobalt:steps';

export function parseAvatar(value: string | null | undefined): {
  color: (typeof AVATAR_COLORS)[number];
  pattern: AvatarPatternId;
} {
  const [rawColor, rawPattern] = (value ?? '').split(':');
  const color = AVATAR_COLORS.find((c) => c.id === rawColor) ?? AVATAR_COLORS[0];
  const pattern = (PATTERN_IDS.has(rawPattern ?? '') ? rawPattern : 'steps') as AvatarPatternId;
  return { color, pattern };
}

export function isValidAvatar(value: string): value is AvatarValue {
  const [color, pattern, ...rest] = value.split(':');
  return rest.length === 0 && COLOR_IDS.has(color) && PATTERN_IDS.has(pattern);
}

export function avatarInitials(displayName: string): string {
  const parts = displayName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'OM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function makeAvatar(colorId: AvatarColorId, patternId: AvatarPatternId): AvatarValue {
  return `${colorId}:${patternId}`;
}

/** Pick a deterministic starting avatar from a tag or name. */
export function suggestedAvatar(seed: string): AvatarValue {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const color = AVATAR_COLORS[hash % AVATAR_COLORS.length];
  const pattern = AVATAR_PATTERNS[(hash >> 3) % AVATAR_PATTERNS.length];
  return makeAvatar(color.id, pattern.id) as AvatarValue;
}
