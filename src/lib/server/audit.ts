import { run, type Queryable } from './db';

/** Append a traceable event to the audit log. Never pass secrets here. */
export async function audit(
  q: Queryable,
  entry: { userId?: string | null; type: string; detail?: unknown; ipHash?: string | null; now: number },
): Promise<void> {
  await run(q, 'INSERT INTO audit_log (user_id, type, detail, ip_hash, created_at) VALUES (?, ?, ?, ?, ?)', [
    entry.userId ?? null,
    entry.type,
    entry.detail === undefined ? null : JSON.stringify(entry.detail),
    entry.ipHash ?? null,
    entry.now,
  ]);
}
