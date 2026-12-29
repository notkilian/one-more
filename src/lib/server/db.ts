import { createClient, type Client, type InStatement, type InValue, type ResultSet, type Transaction } from '@libsql/client';
import fs from 'node:fs';
import path from 'node:path';

export type Queryable = Pick<Client, 'execute'>;
export type Tx = Transaction;

const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS challenges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    year INTEGER NOT NULL UNIQUE,
    start_at INTEGER NOT NULL,
    end_at INTEGER NOT NULL,
    timezone TEXT NOT NULL DEFAULT 'Etc/GMT-1',
    status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'COMPLETED'))
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    tag TEXT NOT NULL,
    tag_lower TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    avatar TEXT NOT NULL,
    recovery_hash TEXT NOT NULL UNIQUE,
    recovery_created_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    challenge_year INTEGER NOT NULL,
    challenge_status TEXT NOT NULL CHECK (challenge_status IN ('ACTIVE', 'DAY_COMPLETED', 'ELIMINATED', 'WINNER')),
    last_successful_day INTEGER NOT NULL DEFAULT 0,
    total_pushups INTEGER NOT NULL DEFAULT 0,
    streak_best INTEGER NOT NULL DEFAULT 0,
    eliminated_day INTEGER,
    eliminated_at INTEGER,
    joined_day INTEGER NOT NULL DEFAULT 1,
    calibrated_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_users_year_status ON users (challenge_year, challenge_status)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    user_agent TEXT,
    ip_hash TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id)`,
  `CREATE TABLE IF NOT EXISTS friendships (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    friend_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED')),
    created_at INTEGER NOT NULL,
    responded_at INTEGER,
    CHECK (user_id <> friend_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_friendships_friend ON friendships (friend_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_friendships_user ON friendships (user_id, status)`,
  `CREATE TABLE IF NOT EXISTS training_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    challenge_year INTEGER NOT NULL,
    challenge_day INTEGER NOT NULL,
    target_at_start INTEGER NOT NULL,
    repetitions INTEGER NOT NULL DEFAULT 0,
    started_at INTEGER NOT NULL,
    completed_at INTEGER,
    deadline INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('IN_PROGRESS', 'COMPLETED', 'EXPIRED', 'REJECTED', 'CANCELLED')),
    verification_status TEXT NOT NULL CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED')),
    metadata TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_training_user_day ON training_sessions (user_id, challenge_year, challenge_day)`,
  `CREATE TABLE IF NOT EXISTS daily_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    challenge_year INTEGER NOT NULL,
    challenge_day INTEGER NOT NULL,
    target INTEGER NOT NULL,
    completed_repetitions INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK (status IN ('PENDING', 'COMPLETED', 'MISSED')),
    deadline INTEGER NOT NULL,
    completed_at INTEGER,
    updated_at INTEGER NOT NULL,
    UNIQUE (user_id, challenge_year, challenge_day)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_progress_year_day ON daily_progress (challenge_year, challenge_day)`,
  `CREATE TABLE IF NOT EXISTS challenge_results (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    year INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('WINNER', 'ELIMINATED')),
    last_successful_day INTEGER NOT NULL,
    total_pushups INTEGER NOT NULL,
    best_streak INTEGER NOT NULL,
    completed_days INTEGER NOT NULL,
    eliminated_day INTEGER,
    archived_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, year)
  )`,
  `CREATE TABLE IF NOT EXISTS recovery_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ip_hash TEXT NOT NULL,
    code_fingerprint TEXT NOT NULL,
    success INTEGER NOT NULL DEFAULT 0,
    reason TEXT NOT NULL,
    user_agent TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_recovery_ip_time ON recovery_attempts (ip_hash, created_at)`,
  `CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT,
    type TEXT NOT NULL,
    detail TEXT,
    ip_hash TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_audit_user_time ON audit_log (user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS notification_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    challenge_year INTEGER NOT NULL,
    challenge_day INTEGER NOT NULL,
    kind TEXT NOT NULL,
    sent_at INTEGER NOT NULL,
    UNIQUE (user_id, challenge_year, challenge_day, kind)
  )`,
];

export function rowsOf<T>(result: ResultSet): T[] {
  return result.rows.map((row) => {
    const obj: Record<string, unknown> = {};
    for (let i = 0; i < result.columns.length; i++) {
      obj[result.columns[i]] = row[i];
    }
    return obj as T;
  });
}

export async function all<T>(q: Queryable, sql: string, args: InValue[] = []): Promise<T[]> {
  const stmt: InStatement = args.length > 0 ? { sql, args } : sql;
  return rowsOf<T>(await q.execute(stmt));
}

export async function one<T>(q: Queryable, sql: string, args: InValue[] = []): Promise<T | null> {
  const rows = await all<T>(q, sql, args);
  return rows.length > 0 ? rows[0] : null;
}

export async function run(q: Queryable, sql: string, args: InValue[] = []) {
  const stmt: InStatement = args.length > 0 ? { sql, args } : sql;
  return q.execute(stmt);
}

function isBusyError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (typeof code === 'string' && code.startsWith('SQLITE_BUSY')) return true;
  return typeof message === 'string' && /database (table )?is locked/i.test(message);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Run a write transaction, retrying briefly when a local SQLite file is
 * write-locked by another process. The transaction is rolled back before a
 * retry, so the callback only ever commits once.
 */
export async function withWriteTx<T>(client: Client, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  const maxAttempts = 3;
  for (let attempt = 0; ; attempt++) {
    let tx: Transaction | null = null;
    try {
      tx = await client.transaction('write');
      const result = await fn(tx);
      await tx.commit();
      return result;
    } catch (error) {
      if (tx) {
        try {
          await tx.rollback();
        } catch {
          // The transaction may already be closed by libSQL on certain errors.
        }
      }
      if (isBusyError(error) && attempt < maxAttempts - 1) {
        await sleep(80 * (attempt + 1) + Math.floor(Math.random() * 60));
        continue;
      }
      throw error;
    } finally {
      tx?.close();
    }
  }
}

export function resolveDatabaseUrl(rawUrl?: string): { url: string; authToken?: string } {
  const raw = rawUrl ?? process.env.DATABASE_URL ?? 'file:./data/onemore.db';
  const authToken = process.env.DATABASE_AUTH_TOKEN || undefined;

  if (raw.startsWith('file:')) {
    const filePart = raw.slice('file:'.length);
    const absolute = path.isAbsolute(filePart) ? filePart : path.resolve(/* turbopackIgnore: true */ process.cwd(), filePart);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    return { url: `file:${absolute}`, authToken };
  }

  return { url: raw, authToken };
}

async function applySchema(client: Client): Promise<void> {
  const maxAttempts = 3;
  for (let attempt = 0; ; attempt++) {
    try {
      await client.batch(SCHEMA, 'write');
      return;
    } catch (error) {
      // Remote libSQL databases can answer a concurrent cold-start schema
      // batch with SQLITE_BUSY. CREATE TABLE IF NOT EXISTS is safe to repeat.
      if (!isBusyError(error) || attempt >= maxAttempts - 1) throw error;
      await sleep(80 * (attempt + 1) + Math.floor(Math.random() * 60));
    }
  }
}

export async function createDatabase(rawUrl?: string): Promise<Client> {
  const { url, authToken } = resolveDatabaseUrl(rawUrl);
  const isLocalFile = url.startsWith('file:');
  // `timeout` is libSQL's busy timeout for local file databases. It applies to
  // pooled connections and transactions, unlike a one-off PRAGMA statement.
  const client = createClient({ url, authToken, ...(isLocalFile ? { timeout: 8000 } : {}) });
  if (isLocalFile) {
    await client.execute('PRAGMA journal_mode = WAL');
  }
  await client.execute('PRAGMA foreign_keys = ON');
  await applySchema(client);
  return client;
}

declare global {
  // eslint-disable-next-line no-var
  var __onemoreDb: Promise<Client> | undefined;
  // eslint-disable-next-line no-var
  var __onemoreDbUrl: string | undefined;
}

export async function getDb(): Promise<Client> {
  const { url } = resolveDatabaseUrl();
  if (!globalThis.__onemoreDb || globalThis.__onemoreDbUrl !== url) {
    globalThis.__onemoreDbUrl = url;
    globalThis.__onemoreDb = createDatabase();
  }
  return globalThis.__onemoreDb;
}
