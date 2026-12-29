'use client';

import { AVATAR_COLORS, AVATAR_PATTERNS, makeAvatar, parseAvatar, type AvatarValue } from '@/lib/avatars';
import { Avatar } from './Avatar';

export function AvatarBuilder({
  value,
  name,
  onChange,
  label = 'Avatar',
}: {
  value: AvatarValue | string;
  name: string;
  onChange: (value: AvatarValue) => void;
  label?: string;
}) {
  const { color, pattern } = parseAvatar(value);
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-5">
      <Avatar avatar={value} name={name || 'OneMore'} size={88} className="shadow-none" />
      <div className="min-w-0 flex-1 space-y-3.5">
        <div>
          <p className="mb-2 text-[0.78rem] font-semibold uppercase tracking-[0.08em] text-muted" id="avatar-color-label">
            {label} colour
          </p>
          <div className="flex flex-wrap gap-2.5" role="group" aria-labelledby="avatar-color-label">
            {AVATAR_COLORS.map((c) => {
              const selected = c.id === color.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-label={`${c.id} colour`}
                  aria-pressed={selected}
                  onClick={() => onChange(makeAvatar(c.id, pattern))}
                  className={`h-8 w-8 rounded-full transition-transform hover:scale-105 ${
                    selected ? 'ring-2 ring-chalk ring-offset-2 ring-offset-panel' : 'ring-1 ring-white/10'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              );
            })}
          </div>
        </div>
        <div>
          <p className="mb-2 text-[0.78rem] font-semibold uppercase tracking-[0.08em] text-muted" id="avatar-pattern-label">
            Kit pattern
          </p>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby="avatar-pattern-label">
            {AVATAR_PATTERNS.map((p) => {
              const selected = p.id === pattern;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onChange(makeAvatar(color.id, p.id))}
                  className={`rounded-full border px-3 py-1.5 text-[0.78rem] font-semibold leading-none transition-colors ${
                    selected
                      ? 'border-chalk bg-chalk text-ink'
                      : 'border-line-strong bg-transparent text-muted hover:border-[#4b5c6e] hover:text-chalk'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
