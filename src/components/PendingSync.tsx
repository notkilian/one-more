'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { CheckIcon, WifiOffIcon, XIcon } from '@/components/Icons';
import { postPendingSet, readPendingSets, removePendingSet, PENDING_EVENT, type PendingSet } from '@/lib/client/pending';

interface Notice {
  tone: 'ok' | 'warn';
  text: string;
}

/**
 * Global janitor for training sets that could not be uploaded immediately
 * (connection dropped, tab reloaded while syncing). It retries automatically
 * when the connection returns and tells the user exactly what happened.
 */
export function PendingSync({ userId }: { userId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, setPending] = useState<PendingSet[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [retrying, setRetrying] = useState(false);
  const syncingRef = useRef(false);
  const noticeTimer = useRef<number | null>(null);

  const refreshList = useCallback(() => {
    setPending(readPendingSets().filter((item) => item.userId === userId));
  }, [userId]);

  const showNotice = useCallback((next: Notice) => {
    setNotice(next);
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 6500);
  }, []);

  const syncAll = useCallback(async () => {
    if (syncingRef.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      refreshList();
      return;
    }
    const items = readPendingSets().filter((item) => item.userId === userId);
    refreshList();
    if (items.length === 0) return;
    syncingRef.current = true;
    setRetrying(true);
    let acceptedAny = false;
    let latestNotice: Notice | null = null;

    try {
      for (const item of items) {
        const outcome = await postPendingSet(item);
        if (outcome.kind === 'synced') {
          removePendingSet(item.sessionId);
          if (outcome.result.accepted) {
            acceptedAny = true;
            latestNotice =
              outcome.result.outcome === 'DUPLICATE' || outcome.result.progress.status === 'COMPLETED'
                ? { tone: 'ok', text: `Saved set synced. Day ${item.day} is complete.` }
                : { tone: 'ok', text: `Saved set synced: ${outcome.result.repetitions} reps confirmed.` };
          } else {
            latestNotice = { tone: 'warn', text: `Saved set not counted: ${outcome.result.message}` };
          }
        } else if (outcome.kind === 'rejected') {
          removePendingSet(item.sessionId);
          latestNotice = { tone: 'warn', text: `Saved set rejected: ${outcome.message}` };
        }
        // retry: keep the item queued for the next attempt
      }
    } finally {
      syncingRef.current = false;
      setRetrying(false);
      refreshList();
      if (latestNotice) showNotice(latestNotice);
      if (acceptedAny) router.refresh();
    }
  }, [refreshList, router, showNotice, userId]);

  useEffect(() => {
    refreshList();
    const onQueueChange = () => refreshList();
    const onOnline = () => void syncAll();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void syncAll();
    };
    window.addEventListener(PENDING_EVENT, onQueueChange);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    void syncAll();
    return () => {
      window.removeEventListener(PENDING_EVENT, onQueueChange);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    };
    // pathname triggers a fresh attempt after navigation, e.g. back online.
  }, [pathname, refreshList, syncAll]);

  const visibleNotice: Notice | null =
    notice ??
    (pending.length > 0
      ? {
          tone: 'warn',
          text: `${pending.length} saved ${pending.length === 1 ? 'set is' : 'sets are'} waiting to sync. Keep the app open and reconnect before the deadline.`,
        }
      : null);

  if (!visibleNotice) return null;

  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-[82px] z-50 flex justify-center md:inset-x-auto md:bottom-6 md:right-6 md:justify-end">
      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-auto flex max-w-[440px] items-start gap-3 rounded-2xl border px-4 py-3.5 shadow-[0_18px_50px_rgba(0,0,0,0.45)] backdrop-blur-md ${
          visibleNotice.tone === 'ok'
            ? 'border-turf/40 bg-[#0d1b15]/95 text-[#a8f0c8]'
            : 'border-amber/40 bg-[#1b1508]/95 text-[#f5d79e]'
        }`}
      >
        {visibleNotice.tone === 'ok' ? (
          <CheckIcon size={18} className="mt-0.5 shrink-0 text-turf" />
        ) : (
          <WifiOffIcon size={18} className="mt-0.5 shrink-0 text-amber" />
        )}
        <p className="min-w-0 flex-1 text-[0.86rem] leading-snug">{visibleNotice.text}</p>
        {pending.length > 0 ? (
          <button
            type="button"
            onClick={() => void syncAll()}
            disabled={retrying}
            className="shrink-0 rounded-full border border-current/30 px-2.5 py-1 text-[0.76rem] font-semibold leading-none hover:bg-white/5 disabled:opacity-50"
          >
            {retrying ? 'Trying…' : 'Retry'}
          </button>
        ) : (
          <button type="button" aria-label="Dismiss" onClick={() => setNotice(null)} className="shrink-0 opacity-70 hover:opacity-100">
            <XIcon size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
