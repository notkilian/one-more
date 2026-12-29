'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { formatRecoveryCode, normalizeRecoveryCode, RECOVERY_CODE_LENGTH } from '@/lib/recovery';

export function RestoreForm() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function handleChange(value: string) {
    const normalized = normalizeRecoveryCode(value).slice(0, 24);
    setCode(normalized.length > 0 ? formatRecoveryCode(normalized) : '');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const normalized = normalizeRecoveryCode(code);
    if (normalized.length !== RECOVERY_CODE_LENGTH) {
      setError('A recovery code has 24 characters in six groups of four.');
      return;
    }
    setLoading(true);
    try {
      const response = await fetch('/api/auth/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) {
        setError(data?.error?.message ?? 'Restore failed. Check the code and try again.');
        return;
      }
      router.push('/dashboard');
      router.refresh();
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-7 space-y-5">
      <div>
        <label htmlFor="recovery-code" className="field-label">
          Recovery code
        </label>
        <input
          id="recovery-code"
          name="code"
          type="text"
          inputMode="text"
          autoCapitalize="characters"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
          value={code}
          onChange={(event) => handleChange(event.target.value)}
          aria-describedby="recovery-hint"
          aria-invalid={error ? true : undefined}
          className="field-input h-[60px] font-mono text-[1.02rem] uppercase tracking-[0.08em] placeholder:text-[#56616e] sm:text-[1.16rem]"
        />
        <p id="recovery-hint" className="field-hint">
          Use the exact code shown when the account was created. Spaces, dashes and lowercase letters are fine.
        </p>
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
            Checking code…
          </>
        ) : (
          'Restore account'
        )}
      </button>
    </form>
  );
}
