'use client';

import type { TrainingResultDTO } from '@/lib/types';

export interface PendingSet {
  sessionId: string;
  userId: string;
  reps: number;
  durationsMs: number[];
  target: number;
  day: number;
  deadlineAt: number;
  queuedAt: number;
}

const KEY = 'onemore_pending_sets_v1';
export const PENDING_EVENT = 'onemore:pending-changed';

export function readPendingSets(): PendingSet[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is PendingSet => {
      if (!item || typeof item !== 'object') return false;
      const p = item as Partial<PendingSet>;
      return typeof p.sessionId === 'string' && typeof p.userId === 'string' && typeof p.reps === 'number';
    });
  } catch {
    return [];
  }
}

function writePendingSets(list: PendingSet[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage may be unavailable; the in-memory caller still keeps its data.
  }
  window.dispatchEvent(new CustomEvent(PENDING_EVENT));
}

export function upsertPendingSet(item: PendingSet): void {
  const list = readPendingSets().filter((entry) => entry.sessionId !== item.sessionId);
  list.push(item);
  writePendingSets(list);
}

export function removePendingSet(sessionId: string): void {
  writePendingSets(readPendingSets().filter((entry) => entry.sessionId !== sessionId));
}

export type SubmitOutcome =
  | { kind: 'synced'; result: TrainingResultDTO }
  | { kind: 'retry'; message: string }
  | { kind: 'rejected'; message: string };

/** Submit a stored set. Network failures and server hiccups are retryable. */
export async function postPendingSet(item: PendingSet): Promise<SubmitOutcome> {
  let response: Response;
  try {
    response = await fetch('/api/training/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: item.sessionId,
        repetitions: item.reps,
        repDurationsMs: item.durationsMs.slice(0, item.reps),
      }),
    });
  } catch {
    return { kind: 'retry', message: 'No connection.' };
  }

  if (response.ok) {
    try {
      const result = (await response.json()) as TrainingResultDTO;
      return { kind: 'synced', result };
    } catch {
      return { kind: 'retry', message: 'Unexpected server response.' };
    }
  }

  let message = 'The server refused this set.';
  try {
    const data = (await response.json()) as { error?: { message?: string } };
    if (data?.error?.message) message = data.error.message;
  } catch {
    // keep generic message
  }

  if (response.status === 401 || response.status === 408 || response.status === 429 || response.status >= 500) {
    return { kind: 'retry', message };
  }
  return { kind: 'rejected', message };
}
