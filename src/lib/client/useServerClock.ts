'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const STORAGE_KEY = 'onemore_clock_v1';
const SYNC_INTERVAL_MS = 30_000;

interface ClockAnchor {
  serverAt: number;
  /** performance.now() when this anchor was received in this page session. */
  perfAt: number | null;
  /** Date.now() when this anchor was received; only used for cached reloads. */
  localAt: number;
}

function computeNow(anchor: ClockAnchor | null): number | null {
  if (!anchor) return null;
  if (anchor.perfAt !== null) {
    const perf = typeof performance !== 'undefined' ? performance.now() : 0;
    return anchor.serverAt + (perf - anchor.perfAt);
  }
  // Offline reload: continue from the last known server time using elapsed
  // wall time since it was cached. This is the only fallback, never the
  // primary source while online.
  return anchor.serverAt + (Date.now() - anchor.localAt);
}

function readCachedAnchor(): ClockAnchor | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { serverAt?: unknown; localAt?: unknown };
    if (typeof parsed.serverAt === 'number' && typeof parsed.localAt === 'number') {
      return { serverAt: parsed.serverAt, perfAt: null, localAt: parsed.localAt };
    }
  } catch {
    // Ignore corrupt or unavailable storage.
  }
  return null;
}

export interface ServerClock {
  now: number | null;
  synced: boolean;
  /** True while the browser reports a connection and the last sync worked. */
  fresh: boolean;
  online: boolean;
  lastSyncFailed: boolean;
  resync: () => Promise<boolean>;
}

/**
 * Server-synchronised clock. While online it periodically re-anchors to
 * /api/time and advances with the monotonic performance clock, so changing
 * the device clock or timezone has no effect. During a connection loss it
 * keeps counting from the last known server time.
 */
export function useServerClock(initialServerNow?: number): ServerClock {
  const anchorRef = useRef<ClockAnchor | null>(null);
  const [now, setNow] = useState<number | null>(initialServerNow ?? null);
  const [online, setOnline] = useState(true);
  const [lastSyncFailed, setLastSyncFailed] = useState(false);
  const mountedRef = useRef(true);
  const initialisedRef = useRef(false);

  const resync = useCallback(async (): Promise<boolean> => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setOnline(false);
      setLastSyncFailed(true);
      return false;
    }
    try {
      const response = await fetch('/api/time', { cache: 'no-store', signal: AbortSignal.timeout(6000) });
      if (!response.ok) throw new Error(`Time sync failed: ${response.status}`);
      const data = (await response.json()) as { now?: unknown };
      if (typeof data.now !== 'number') throw new Error('Time sync returned no clock.');
      const anchor: ClockAnchor = { serverAt: data.now, perfAt: performance.now(), localAt: Date.now() };
      anchorRef.current = anchor;
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ serverAt: anchor.serverAt, localAt: anchor.localAt }));
      } catch {
        // Private mode / quota: keep the in-memory anchor.
      }
      if (!mountedRef.current) return true;
      setNow(data.now);
      setOnline(true);
      setLastSyncFailed(false);
      return true;
    } catch {
      if (mountedRef.current) {
        setLastSyncFailed(true);
        if (typeof navigator !== 'undefined' && navigator.onLine === false) setOnline(false);
      }
      return false;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    if (!initialisedRef.current) {
      initialisedRef.current = true;
      if (initialServerNow != null) {
        anchorRef.current = { serverAt: initialServerNow, perfAt: performance.now(), localAt: Date.now() };
        setNow(initialServerNow);
      } else {
        const cached = readCachedAnchor();
        if (cached) {
          anchorRef.current = cached;
          setNow(computeNow(cached));
        }
      }
    }

    const tick = () => {
      const next = computeNow(anchorRef.current);
      if (next !== null) setNow(next);
    };
    const tickId = window.setInterval(tick, 250);

    const handleOnline = () => {
      setOnline(true);
      void resync();
    };
    const handleOffline = () => {
      setOnline(false);
      setLastSyncFailed(true);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void resync();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    void resync();
    const syncId = window.setInterval(() => {
      if (document.visibilityState === 'visible') void resync();
    }, SYNC_INTERVAL_MS);

    return () => {
      mountedRef.current = false;
      window.clearInterval(tickId);
      window.clearInterval(syncId);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [initialServerNow, resync]);

  return {
    now,
    synced: now !== null,
    fresh: online && !lastSyncFailed,
    online,
    lastSyncFailed,
    resync,
  };
}
