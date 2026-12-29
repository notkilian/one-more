'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AvatarBuilder } from '@/components/AvatarBuilder';
import { CheckIcon } from '@/components/Icons';

interface Baseline {
  displayName: string;
  tag: string;
  avatar: string;
}

export function ProfileSettings({ user }: { user: Baseline }) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [tag, setTag] = useState(user.tag);
  const [avatar, setAvatar] = useState<string>(user.avatar);
  const [baseline, setBaseline] = useState<Baseline>({ displayName: user.displayName, tag: user.tag, avatar: user.avatar });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const dirty = displayName.trim() !== baseline.displayName || tag.toLowerCase() !== baseline.tag || avatar !== baseline.avatar;

  function edit(next: () => void) {
    setSaved(false);
    setError(null);
    next();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !dirty) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const response = await fetch('/api/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: displayName.trim(), tag: tag.toLowerCase(), avatar }),
      });
      const data = (await response.json().catch(() => null)) as
        | { user?: { displayName: string; tag: string; avatar: string }; error?: { message?: string } }
        | null;
      if (!response.ok || !data?.user) {
        setError(data?.error?.message ?? 'Could not save your profile. Try again.');
        return;
      }
      const next = { displayName: data.user.displayName, tag: data.user.tag, avatar: data.user.avatar };
      setDisplayName(next.displayName);
      setTag(next.tag);
      setAvatar(next.avatar);
      setBaseline(next);
      setSaved(true);
      router.refresh();
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-5 space-y-5" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="settings-display-name" className="field-label">
            Display name
          </label>
          <input
            id="settings-display-name"
            type="text"
            className="field-input"
            value={displayName}
            maxLength={32}
            autoComplete="nickname"
            onChange={(event) => edit(() => setDisplayName(event.target.value))}
            aria-describedby="settings-display-name-hint"
          />
          <p id="settings-display-name-hint" className="field-hint">
            2–32 characters. Shown on the leaderboard and your profile.
          </p>
        </div>
        <div>
          <label htmlFor="settings-tag" className="field-label">
            @tag
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[1rem] font-semibold text-muted" aria-hidden="true">
              @
            </span>
            <input
              id="settings-tag"
              type="text"
              className="field-input pl-7"
              value={tag}
              maxLength={20}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              onChange={(event) => edit(() => setTag(event.target.value.toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9_]/g, '').slice(0, 20)))}
              aria-describedby="settings-tag-hint"
            />
          </div>
          <p id="settings-tag-hint" className="field-hint">
            3–20 characters: start with a letter, then letters, numbers or underscores. Changing it changes your profile
            link and the handle friends search for.
          </p>
        </div>
      </div>

      <div>
        <p className="field-label">Avatar</p>
        <AvatarBuilder value={avatar} name={displayName || 'OneMore'} onChange={(value) => edit(() => setAvatar(value))} />
      </div>

      {error ? (
        <div className="form-error" role="alert">
          {error}
        </div>
      ) : null}
      {saved ? (
        <div className="form-success" role="status">
          <CheckIcon size={17} className="mt-0.5 shrink-0" />
          Profile saved. Your public profile and leaderboard entry are up to date.
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={saving || !dirty}>
          {saving ? <span className="spinner" aria-hidden="true" /> : null}
          {saving ? 'Saving…' : 'Save profile'}
        </button>
        {dirty ? <span className="text-[0.82rem] text-muted">You have unsaved changes.</span> : null}
      </div>
    </form>
  );
}
