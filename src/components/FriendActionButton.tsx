'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckIcon, PlusIcon } from '@/components/Icons';

type Relation = 'friends' | 'incoming' | 'outgoing' | 'none';

async function post(path: string, body: Record<string, unknown>): Promise<{ ok: boolean; data?: unknown; message?: string }> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => null)) as
      | { error?: { message?: string }; friendshipId?: string; status?: string }
      | null;
    if (response.ok) return { ok: true, data };
    return { ok: false, message: data?.error?.message ?? 'That action did not work. Try again.' };
  } catch {
    return { ok: false, message: 'Could not reach the server. Check your connection and try again.' };
  }
}

export function FriendActionButton({
  targetUserId,
  targetName,
  initialRelation,
  initialFriendshipId,
}: {
  targetUserId: string;
  targetName: string;
  initialRelation: Relation;
  initialFriendshipId: string | null;
}) {
  const router = useRouter();
  const [relation, setRelation] = useState<Relation>(initialRelation);
  const [friendshipId, setFriendshipId] = useState<string | null>(initialFriendshipId);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRelation(initialRelation);
    setFriendshipId(initialFriendshipId);
  }, [initialRelation, initialFriendshipId]);

  async function run(action: 'request' | 'accept' | 'decline' | 'cancel' | 'remove') {
    if (busy) return;
    if (action === 'remove' && !window.confirm(`Remove ${targetName} from your friends?`)) return;
    setBusy(action);
    setError(null);
    let result: { ok: boolean; data?: unknown; message?: string };
    if (action === 'request') {
      result = await post('/api/friends/request', { userId: targetUserId });
    } else if (action === 'accept' || action === 'decline') {
      if (!friendshipId) {
        setBusy(null);
        setError('Reload the page, then try again.');
        return;
      }
      result = await post('/api/friends/respond', { friendshipId, action });
    } else {
      if (!friendshipId) {
        setBusy(null);
        setError('Reload the page, then try again.');
        return;
      }
      result = await post('/api/friends/remove', { friendshipId });
    }
    setBusy(null);
    if (!result.ok) {
      setError(result.message ?? 'That action did not work. Try again.');
      return;
    }
    if (action === 'request') {
      const payload = result.data as { status?: string; friendshipId?: string } | null;
      if (payload?.status === 'ACCEPTED') setRelation('friends');
      else setRelation('outgoing');
      if (payload?.friendshipId) setFriendshipId(payload.friendshipId);
    } else if (action === 'accept') {
      setRelation('friends');
    } else {
      setRelation('none');
      setFriendshipId(null);
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <div className="flex flex-wrap items-center gap-2.5">
        {relation === 'none' ? (
          <button type="button" onClick={() => void run('request')} disabled={busy !== null} className="btn btn-primary">
            {busy === 'request' ? <span className="spinner" aria-hidden="true" /> : <PlusIcon size={17} />}
            Add friend
          </button>
        ) : null}

        {relation === 'outgoing' ? (
          <>
            <span className="inline-flex items-center gap-2 rounded-full border border-line px-3.5 py-2 text-[0.84rem] font-medium leading-none text-muted">
              Request sent
            </span>
            <button type="button" onClick={() => void run('cancel')} disabled={busy !== null} className="btn btn-quiet btn-sm">
              {busy === 'cancel' ? 'Cancelling…' : 'Cancel request'}
            </button>
          </>
        ) : null}

        {relation === 'incoming' ? (
          <>
            <button type="button" onClick={() => void run('accept')} disabled={busy !== null} className="btn btn-primary">
              {busy === 'accept' ? <span className="spinner" aria-hidden="true" /> : <CheckIcon size={17} />}
              Accept request
            </button>
            <button type="button" onClick={() => void run('decline')} disabled={busy !== null} className="btn btn-ghost">
              {busy === 'decline' ? <span className="spinner" aria-hidden="true" /> : 'Decline'}
            </button>
          </>
        ) : null}

        {relation === 'friends' ? (
          <>
            <span className="inline-flex items-center gap-2 rounded-full border border-turf/35 px-3.5 py-2 text-[0.84rem] font-medium leading-none text-[#8cebb8]">
              <CheckIcon size={15} />
              Friends
            </span>
            <button type="button" onClick={() => void run('remove')} disabled={busy !== null} className="btn btn-quiet btn-sm">
              {busy === 'remove' ? 'Removing…' : 'Remove friend'}
            </button>
          </>
        ) : null}
      </div>
      {error ? (
        <p className="max-w-[280px] text-[0.8rem] leading-snug text-[#ffaaa4] sm:text-right" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
