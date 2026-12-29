'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

async function post(path: string, body: Record<string, unknown>): Promise<{ ok: boolean; message?: string }> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (response.ok) return { ok: true };
    const data = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    return { ok: false, message: data?.error?.message ?? 'That action did not work. Try again.' };
  } catch {
    return { ok: false, message: 'Could not reach the server. Check your connection and try again.' };
  }
}

export function FriendRequestButtons({ friendshipId, direction }: { friendshipId: string; direction: 'incoming' | 'outgoing' }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(action: 'accept' | 'decline' | 'cancel') {
    if (busy) return;
    setBusy(action);
    setError(null);
    const result =
      action === 'cancel'
        ? await post('/api/friends/remove', { friendshipId })
        : await post('/api/friends/respond', { friendshipId, action });
    setBusy(null);
    if (!result.ok) {
      setError(result.message ?? 'That action did not work.');
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex shrink-0 items-center gap-2">
        {direction === 'incoming' ? (
          <>
            <button type="button" onClick={() => void run('accept')} disabled={busy !== null} className="btn btn-primary btn-sm px-3.5">
              {busy === 'accept' ? <span className="spinner" aria-hidden="true" /> : 'Accept'}
            </button>
            <button type="button" onClick={() => void run('decline')} disabled={busy !== null} className="btn btn-ghost btn-sm px-3.5">
              {busy === 'decline' ? <span className="spinner" aria-hidden="true" /> : 'Decline'}
            </button>
          </>
        ) : (
          <button type="button" onClick={() => void run('cancel')} disabled={busy !== null} className="btn btn-quiet btn-sm">
            {busy === 'cancel' ? 'Cancelling…' : 'Cancel request'}
          </button>
        )}
      </div>
      {error ? (
        <p className="max-w-[220px] text-right text-[0.76rem] leading-snug text-[#ffaaa4]" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function RemoveFriendButton({ friendshipId, tag, className = '' }: { friendshipId: string; tag: string; className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (busy) return;
    if (!window.confirm(`Remove @${tag} from your friends?`)) return;
    setBusy(true);
    setError(null);
    const result = await post('/api/friends/remove', { friendshipId });
    setBusy(false);
    if (!result.ok) {
      setError(result.message ?? 'Could not remove this friend.');
      return;
    }
    router.refresh();
  }

  return (
    <div className={`flex shrink-0 flex-col items-end gap-1 ${className}`}>
      <button
        type="button"
        onClick={() => void remove()}
        disabled={busy}
        aria-label={`Remove @${tag} from friends`}
        title={`Remove @${tag}`}
        className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line text-muted transition-colors hover:border-danger/50 hover:text-danger disabled:opacity-50"
      >
        {busy ? <span className="spinner" aria-hidden="true" /> : <span aria-hidden="true" className="text-[1.05rem] leading-none">×</span>}
      </button>
      {error ? <p className="max-w-[160px] text-right text-[0.72rem] text-[#ffaaa4]">{error}</p> : null}
    </div>
  );
}
