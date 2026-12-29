'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AvatarBuilder } from '@/components/AvatarBuilder';
import { CheckIcon, CopyIcon, DownloadIcon, LockIcon, ShieldIcon } from '@/components/Icons';
import { suggestedAvatar, type AvatarValue } from '@/lib/avatars';
import { formatNumber } from '@/lib/challenge';
import { normalizeRecoveryCode } from '@/lib/recovery';

const TAG_RE = /^[a-z][a-z0-9_]{2,19}$/;

export interface RegisterFormProps {
  year: number;
  day: number;
  daysInYear: number;
  target: number;
  lateJoin: boolean;
}

export function RegisterForm({ year, day, target, lateJoin }: RegisterFormProps) {
  const router = useRouter();
  const [step, setStep] = useState<'details' | 'recovery'>('details');
  const [displayName, setDisplayName] = useState('');
  const [tag, setTag] = useState('');
  const [avatar, setAvatar] = useState<AvatarValue>('cobalt:steps');
  const [avatarTouched, setAvatarTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState<'idle' | 'ok' | 'failed'>('idle');
  const [entering, setEntering] = useState(false);

  useEffect(() => {
    if (step !== 'recovery') return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [step]);

  function handleTagChange(value: string) {
    const next = value
      .toLowerCase()
      .replace(/^@+/, '')
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 20);
    setTag(next);
    if (!avatarTouched) setAvatar(suggestedAvatar(next || displayName || 'onemore'));
  }

  function handleNameChange(value: string) {
    setDisplayName(value);
    if (!avatarTouched) setAvatar(suggestedAvatar(tag || value || 'onemore'));
  }

  function handleAvatarChange(value: AvatarValue) {
    setAvatarTouched(true);
    setAvatar(value);
  }

  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const cleanName = displayName.trim().replace(/\s+/g, ' ');
    if (cleanName.length < 2) {
      setError('Display name needs at least 2 characters.');
      return;
    }
    if (cleanName.length > 32) {
      setError('Display name can have at most 32 characters.');
      return;
    }
    if (!TAG_RE.test(tag)) {
      setError('Tags need 3–20 characters: start with a letter, then letters, numbers or underscores.');
      return;
    }
    setLoading(true);
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: cleanName, tag, avatar }),
      });
      const data = (await response.json().catch(() => null)) as
        | { recoveryCode?: string; error?: { message?: string } }
        | null;
      if (!response.ok || !data?.recoveryCode) {
        setError(data?.error?.message ?? 'Account creation failed. Try again.');
        return;
      }
      setRecoveryCode(data.recoveryCode);
      setStep('recovery');
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }

  async function copyCode() {
    if (!recoveryCode) return;
    try {
      await navigator.clipboard.writeText(recoveryCode);
      setCopied('ok');
    } catch {
      setCopied('failed');
    }
  }

  function downloadCode() {
    if (!recoveryCode) return;
    const content = [
      'OneMore — recovery code',
      '========================',
      '',
      `Account: @${tag}`,
      `Recovery code: ${recoveryCode}`,
      '',
      'Keep this file somewhere safe and offline.',
      'This code is the only way to sign back in on another device or after clearing browser data.',
      'Anyone with this code can access the account. OneMore cannot show it again.',
      '',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `onemore-recovery-${tag || 'account'}.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  function enterApp() {
    if (!saved) return;
    setEntering(true);
    router.push('/dashboard');
    router.refresh();
  }

  if (step === 'recovery' && recoveryCode) {
    const groups = recoveryCode.split('-');
    const normalized = normalizeRecoveryCode(recoveryCode);
    return (
      <div className="stage rise-in">
        <p className="inline-flex items-center gap-2 font-display text-[1rem] font-semibold uppercase tracking-[0.1em] text-turf">
          <CheckIcon size={17} />
          Account created
        </p>
        <h1 className="display-title mt-4 text-[clamp(2.8rem,6vw,4.2rem)]">Save your recovery code.</h1>
        <p className="mt-4 max-w-[52ch] text-[0.98rem] leading-relaxed text-[#b9c2cc]">
          This is the only time OneMore will ever show this code. The server stores only a hash, so it cannot be shown
          again. It is the only way back into <strong className="font-semibold text-chalk">@{tag}</strong> on another
          device or after clearing browser data.
        </p>

        <div className="mt-7 rounded-2xl border border-amber/35 bg-ink p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="score-label text-amber">Your personal recovery key</p>
            <span className="text-[0.75rem] text-muted">{normalized.length} characters</span>
          </div>
          <div className="mt-4 flex flex-wrap gap-x-2 gap-y-2" aria-label={`Recovery code: ${recoveryCode}`}>
            {groups.map((group, index) => (
              <span
                key={`${group}-${index}`}
                className="select-all rounded-lg border border-amber/25 bg-[#131007] px-2.5 py-2 font-mono text-[1.08rem] font-semibold tracking-[0.08em] text-amber sm:px-3 sm:text-[1.3rem]"
              >
                {group}
              </span>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <button type="button" onClick={copyCode} className="btn btn-ghost btn-sm">
              <CopyIcon size={16} />
              Copy code
            </button>
            <button type="button" onClick={downloadCode} className="btn btn-ghost btn-sm">
              <DownloadIcon size={16} />
              Download .txt
            </button>
            <span className="self-center text-[0.82rem] text-muted" role="status" aria-live="polite">
              {copied === 'ok' && 'Copied to clipboard.'}
              {copied === 'failed' && 'Copy failed. Select the groups and copy them manually.'}
            </span>
          </div>
        </div>

        <div className="mt-5 flex items-start gap-3 rounded-2xl border border-danger/35 bg-danger/[0.07] px-4 py-3.5">
          <LockIcon size={19} className="mt-0.5 shrink-0 text-danger" />
          <p className="text-[0.9rem] leading-relaxed text-[#ffc4c0]">
            <strong className="font-semibold">Store it offline now.</strong> If you lose this code and lose access to
            this browser, the account and your challenge year are gone. A lost code cannot be reissued. Anyone who has
            it can open the account, so do not share it.
          </p>
        </div>

        <label className="mt-6 flex cursor-pointer items-start gap-3 text-[0.93rem] leading-snug text-chalk">
          <input
            type="checkbox"
            checked={saved}
            onChange={(event) => setSaved(event.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#ffb020]"
          />
          <span>I saved my recovery code somewhere safe and offline.</span>
        </label>

        <button
          type="button"
          onClick={enterApp}
          disabled={!saved || entering}
          className="btn btn-primary btn-block mt-5"
        >
          {entering ? 'Opening OneMore…' : 'Enter OneMore'}
        </button>
        <p className="mt-3 text-center text-[0.8rem] text-muted">
          You can restore this account on any device with the code. It stays valid permanently.
        </p>
      </div>
    );
  }

  return (
    <div className="stage">
      <p className="score-label">{year} challenge</p>
      <h1 className="display-title mt-3 text-[clamp(2.8rem,6vw,4.3rem)]">Create your account.</h1>
      <p className="mt-3 max-w-[48ch] text-[0.98rem] leading-relaxed text-[#b9c2cc]">
        Pick a name and a @tag. No email, no password. A camera and a recovery code do the rest.
      </p>

      {lateJoin ? (
        <div className="mt-6 rounded-2xl border border-amber/35 bg-amber/[0.07] px-4 py-3.5 text-[0.9rem] leading-relaxed text-[#f4d79f]">
          <strong className="font-semibold text-amber">The {year} challenge is already on day {day}.</strong> Everyone
          starts on 1 January and missed days cannot be made up, so accounts created now join as eliminated spectators
          ({formatNumber(target)} push-ups is today&apos;s target). You can follow the field and all profiles right
          away. Your next chance to compete starts on 1 January {year + 1}.
        </div>
      ) : null}

      <form onSubmit={handleRegister} noValidate className="mt-7 space-y-5">
        <div>
          <label htmlFor="displayName" className="field-label">
            Display name
          </label>
          <input
            id="displayName"
            name="displayName"
            type="text"
            autoComplete="nickname"
            placeholder="Kilian Tracker"
            value={displayName}
            onChange={(event) => handleNameChange(event.target.value)}
            maxLength={32}
            aria-invalid={error?.toLowerCase().includes('display name') ? true : undefined}
            className="field-input"
          />
        </div>

        <div>
          <label htmlFor="tag" className="field-label">
            Your @tag
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[1rem] font-semibold text-muted" aria-hidden="true">
              @
            </span>
            <input
              id="tag"
              name="tag"
              type="text"
              inputMode="text"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="kilian"
              value={tag}
              onChange={(event) => handleTagChange(event.target.value)}
              maxLength={20}
              aria-describedby="tag-hint"
              aria-invalid={error?.toLowerCase().includes('tag') ? true : undefined}
              className="field-input pl-8"
            />
          </div>
          <p id="tag-hint" className="field-hint">
            3–20 characters. Start with a letter, then letters, numbers or underscores. Must be unique. Can be changed later.
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-ink/50 p-4 sm:p-5">
          <AvatarBuilder value={avatar} name={displayName || 'OneMore'} onChange={handleAvatarChange} />
          <p className="mt-3 text-[0.78rem] text-muted">Your initials and kit pattern update as you type. Pick any colour and pattern.</p>
        </div>

        {error ? (
          <div className="form-error" role="alert">
            {error}
          </div>
        ) : null}

        <button type="submit" disabled={loading} className="btn btn-primary btn-block btn-lg">
          {loading ? (
            <>
              <span className="spinner" aria-hidden="true" />
              Creating account…
            </>
          ) : (
            'Create account'
          )}
        </button>
      </form>

      <div className="mt-6 flex items-start gap-2.5 border-t border-line pt-5 text-[0.88rem] text-muted">
        <ShieldIcon size={18} className="mt-0.5 shrink-0 text-cobalt" />
        <p>
          Already have an account on another device?{' '}
          <Link href="/login" className="link-underline font-medium text-chalk">
            Restore it with your recovery code
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
