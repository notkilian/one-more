import crypto from 'node:crypto';
import type { Client } from '@libsql/client';
import { challengeAt, deadlineForDay } from '@/lib/challenge';
import { canonicalRecoveryCode, generateRecoveryCode, normalizeRecoveryCode } from '@/lib/recovery';
import type { UserDTO } from '@/lib/types';
import { all, one, run, withWriteTx, type Queryable } from './db';
import { audit } from './audit';
import { AppError, isUniqueConstraintError } from './errors';
import { ensureChallengeState } from './challenge-service';
import type { SessionRow, UserRow } from './rows';
import { toUserDTO } from './rows';
import { parseInput, registerSchema, restoreSchema, updateProfileSchema } from './validation';

export const SESSION_COOKIE = 'om_session';
export const SESSION_TTL_MS = 180 * 24 * 60 * 60 * 1000;
const SESSION_TOUCH_INTERVAL_MS = 5 * 60 * 1000;
const RECOVERY_FAILURE_WINDOW_MS = 15 * 60 * 1000;
const RECOVERY_FAILURE_LIMIT = 8;
const RECOVERY_FAILURE_HOURLY_LIMIT = 24;

export interface RequestMeta {
  ipHash: string;
  userAgent: string;
}

export interface CreatedSession {
  token: string;
  sessionId: string;
  expiresAt: number;
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export async function getAppSecret(q: Queryable): Promise<string> {
  const fromEnv = process.env.APP_SECRET;
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  const existing = await one<{ value: string }>(q, 'SELECT value FROM settings WHERE key = ?', ['app_secret']);
  if (existing?.value) return existing.value;
  const generated = crypto.randomBytes(32).toString('hex');
  await run(q, 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING', ['app_secret', generated]);
  const stored = await one<{ value: string }>(q, 'SELECT value FROM settings WHERE key = ?', ['app_secret']);
  return stored?.value ?? generated;
}

export function hashIp(ip: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(`onemore:ip:v1:${ip || 'unknown'}`).digest('hex').slice(0, 32);
}

export async function ipHashFor(ip: string, q: Queryable): Promise<string> {
  return hashIp(ip, await getAppSecret(q));
}

export function computeRecoveryHash(secret: string, canonicalCode: string): string {
  return crypto.createHmac('sha256', secret).update(`onemore:recovery:v1:${canonicalCode}`).digest('hex');
}

export async function createSession(
  q: Queryable,
  userId: string,
  meta: RequestMeta,
  now: number,
): Promise<CreatedSession> {
  const token = crypto.randomBytes(32).toString('base64url');
  const sessionId = crypto.randomUUID();
  const expiresAt = now + SESSION_TTL_MS;
  await run(
    q,
    `INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, last_seen_at, user_agent, ip_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [sessionId, userId, sha256Hex(token), now, expiresAt, now, meta.userAgent.slice(0, 300), meta.ipHash],
  );
  return { token, sessionId, expiresAt };
}

export async function readSession(
  db: Client,
  token: string | undefined | null,
  now: number,
): Promise<{ session: SessionRow; user: UserRow } | null> {
  if (!token) return null;
  const tokenHash = sha256Hex(token);
  const session = await one<SessionRow>(db, 'SELECT * FROM sessions WHERE token_hash = ?', [tokenHash]);
  if (!session) return null;
  if (session.expires_at <= now) {
    await run(db, 'DELETE FROM sessions WHERE id = ?', [session.id]);
    return null;
  }
  const user = await one<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [session.user_id]);
  if (!user) return null;
  if (now - session.last_seen_at > SESSION_TOUCH_INTERVAL_MS) {
    await run(db, 'UPDATE sessions SET last_seen_at = ? WHERE id = ?', [now, session.id]);
  }
  return { session, user };
}

export async function revokeSession(db: Client, token: string | undefined | null): Promise<void> {
  if (!token) return;
  await run(db, 'DELETE FROM sessions WHERE token_hash = ?', [sha256Hex(token)]);
}

export interface RegisterResult {
  user: UserDTO;
  recoveryCode: string;
  session: CreatedSession;
  lateJoin: boolean;
}

export async function registerUser(
  db: Client,
  input: unknown,
  meta: RequestMeta,
  now: number,
): Promise<RegisterResult> {
  const data = parseInput(registerSchema, input);
  const secret = await getAppSecret(db);

  // Soft cap per network to make bulk account farming for the leaderboard
  // expensive. Eight accounts per day still covers shared households.
  const registrations = await one<{ count: number }>(
    db,
    `SELECT COUNT(*) AS count FROM audit_log WHERE type = 'user.registered' AND ip_hash = ? AND created_at > ?`,
    [meta.ipHash, now - 24 * 60 * 60 * 1000],
  );
  if ((registrations?.count ?? 0) >= 8) {
    throw new AppError('RATE_LIMITED', 429, 'Too many accounts were created from this network today. Try again tomorrow.');
  }

  // Run a global state pass first so old-year accounts are archived and
  // eliminated before the new participant enters the current challenge.
  await ensureChallengeState(db, now);

  const ctx = challengeAt(now);
  const lateJoin = ctx.phase !== 'ACTIVE' || ctx.day > 1;
  const status = lateJoin ? 'ELIMINATED' : 'ACTIVE';

  try {
    return await withWriteTx(db, async (tx) => {
      const existing = await one<{ id: string }>(tx, 'SELECT id FROM users WHERE tag_lower = ?', [data.tag]);
      if (existing) {
        throw new AppError('TAG_TAKEN', 409, `@${data.tag} is already taken. Try another tag.`);
      }

      const userId = crypto.randomUUID();
      const recoveryCode = generateRecoveryCode();
      const canonical = canonicalRecoveryCode(recoveryCode);
      if (!canonical) throw new Error('Generated recovery code failed validation.');
      const recoveryHash = computeRecoveryHash(secret, canonical);

      const eliminatedDay = lateJoin ? 1 : null;
      const eliminatedAt = lateJoin ? deadlineForDay(ctx.year, 1) : null;

      await run(
        tx,
        `INSERT INTO users (
           id, tag, tag_lower, display_name, avatar, recovery_hash, recovery_created_at,
           created_at, updated_at, challenge_year, challenge_status, last_successful_day,
           total_pushups, streak_best, eliminated_day, eliminated_at, joined_day, calibrated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?, NULL)`,
        [
          userId,
          data.tag,
          data.tag,
          data.displayName,
          data.avatar,
          recoveryHash,
          now,
          now,
          now,
          ctx.year,
          status,
          eliminatedDay,
          eliminatedAt,
          lateJoin ? ctx.day : 1,
        ],
      );

      if (!lateJoin && ctx.phase === 'ACTIVE') {
        await run(
          tx,
          `INSERT INTO daily_progress (user_id, challenge_year, challenge_day, target, completed_repetitions, status, deadline, completed_at, updated_at)
           VALUES (?, ?, ?, ?, 0, 'PENDING', ?, NULL, ?)`,
          [userId, ctx.year, ctx.day, ctx.target, ctx.deadlineAt, now],
        );
      }

      const session = await createSession(tx, userId, meta, now);
      await audit(tx, {
        userId,
        type: 'user.registered',
        detail: { tag: data.tag, challengeYear: ctx.year, lateJoin, status },
        ipHash: meta.ipHash,
        now,
      });

      const row = await one<UserRow>(tx, 'SELECT * FROM users WHERE id = ?', [userId]);
      if (!row) throw new Error('User creation failed.');

      return { user: toUserDTO(row), recoveryCode, session, lateJoin };
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError('TAG_TAKEN', 409, `@${data.tag} is already taken. Try another tag.`);
    }
    throw error;
  }
}

export async function restoreAccount(
  db: Client,
  input: unknown,
  meta: RequestMeta,
  now: number,
): Promise<{ user: UserDTO; session: CreatedSession }> {
  const data = parseInput(restoreSchema, input);
  const secret = await getAppSecret(db);
  const genericError = () => new AppError('RESTORE_FAILED', 401, 'That recovery code is not valid.');
  const normalized = normalizeRecoveryCode(data.code);
  const codeFingerprint = crypto
    .createHmac('sha256', secret)
    .update(`onemore:recovery-fingerprint:v1:${normalized}`)
    .digest('hex')
    .slice(0, 16);

  const failures15 = await one<{ count: number }>(
    db,
    'SELECT COUNT(*) AS count FROM recovery_attempts WHERE ip_hash = ? AND success = 0 AND created_at > ?',
    [meta.ipHash, now - RECOVERY_FAILURE_WINDOW_MS],
  );
  if ((failures15?.count ?? 0) >= RECOVERY_FAILURE_LIMIT) {
    await run(
      db,
      'INSERT INTO recovery_attempts (ip_hash, code_fingerprint, success, reason, user_agent, created_at) VALUES (?, ?, 0, ?, ?, ?)',
      [meta.ipHash, codeFingerprint, 'rate_limited', meta.userAgent.slice(0, 300), now],
    );
    throw new AppError('RATE_LIMITED', 429, 'Too many recovery attempts. Wait 15 minutes, then try again.');
  }
  const failuresHour = await one<{ count: number }>(
    db,
    'SELECT COUNT(*) AS count FROM recovery_attempts WHERE ip_hash = ? AND success = 0 AND created_at > ?',
    [meta.ipHash, now - 60 * 60 * 1000],
  );
  if ((failuresHour?.count ?? 0) >= RECOVERY_FAILURE_HOURLY_LIMIT) {
    await run(
      db,
      'INSERT INTO recovery_attempts (ip_hash, code_fingerprint, success, reason, user_agent, created_at) VALUES (?, ?, 0, ?, ?, ?)',
      [meta.ipHash, codeFingerprint, 'rate_limited_hourly', meta.userAgent.slice(0, 300), now],
    );
    throw new AppError('RATE_LIMITED', 429, 'Too many recovery attempts. Wait an hour, then try again.');
  }

  const canonical = canonicalRecoveryCode(data.code);
  if (!canonical) {
    await run(
      db,
      'INSERT INTO recovery_attempts (ip_hash, code_fingerprint, success, reason, user_agent, created_at) VALUES (?, ?, 0, ?, ?, ?)',
      [meta.ipHash, codeFingerprint, 'invalid_format', meta.userAgent.slice(0, 300), now],
    );
    throw genericError();
  }

  const recoveryHash = computeRecoveryHash(secret, canonical);
  await ensureChallengeState(db, now);
  const user = await one<UserRow>(db, 'SELECT * FROM users WHERE recovery_hash = ?', [recoveryHash]);
  if (!user) {
    await run(
      db,
      'INSERT INTO recovery_attempts (ip_hash, code_fingerprint, success, reason, user_agent, created_at) VALUES (?, ?, 0, ?, ?, ?)',
      [meta.ipHash, codeFingerprint, 'code_mismatch', meta.userAgent.slice(0, 300), now],
    );
    throw genericError();
  }

  const result = await withWriteTx(db, async (tx) => {
    const session = await createSession(tx, user.id, meta, now);
    await run(
      tx,
      'INSERT INTO recovery_attempts (ip_hash, code_fingerprint, success, reason, user_agent, created_at) VALUES (?, ?, 1, ?, ?, ?)',
      [meta.ipHash, codeFingerprint, 'restored', meta.userAgent.slice(0, 300), now],
    );
    await audit(tx, {
      userId: user.id,
      type: 'account.restored',
      detail: { via: 'recovery_code' },
      ipHash: meta.ipHash,
      now,
    });
    return session;
  });

  return { user: toUserDTO(user), session: result };
}

export async function updateProfile(
  db: Client,
  userId: string,
  input: unknown,
  meta: RequestMeta,
  now: number,
): Promise<UserDTO> {
  const data = parseInput(updateProfileSchema, input);
  try {
    return await withWriteTx(db, async (tx) => {
      const current = await one<UserRow>(tx, 'SELECT * FROM users WHERE id = ?', [userId]);
      if (!current) throw new AppError('NOT_FOUND', 404, 'Account not found.');

      const nextTag = data.tag ?? current.tag_lower;
      if (nextTag !== current.tag_lower) {
        const taken = await one<{ id: string }>(tx, 'SELECT id FROM users WHERE tag_lower = ? AND id <> ?', [nextTag, userId]);
        if (taken) throw new AppError('TAG_TAKEN', 409, `@${nextTag} is already taken. Try another tag.`);
      }

      const displayName = data.displayName ?? current.display_name;
      const avatar = data.avatar ?? current.avatar;

      await run(
        tx,
        'UPDATE users SET tag = ?, tag_lower = ?, display_name = ?, avatar = ?, updated_at = ? WHERE id = ?',
        [nextTag, nextTag, displayName, avatar, now, userId],
      );

      const changed: string[] = [];
      if (displayName !== current.display_name) changed.push('displayName');
      if (nextTag !== current.tag_lower) changed.push('tag');
      if (avatar !== current.avatar) changed.push('avatar');
      await audit(tx, { userId, type: 'profile.updated', detail: { changed }, ipHash: meta.ipHash, now });

      const updated = await one<UserRow>(tx, 'SELECT * FROM users WHERE id = ?', [userId]);
      if (!updated) throw new Error('Profile update failed.');
      return toUserDTO(updated);
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError('TAG_TAKEN', 409, `@${data.tag ?? ''} is already taken. Try another tag.`);
    }
    throw error;
  }
}

export async function markCalibrated(db: Client, userId: string, now: number): Promise<UserDTO> {
  await run(db, 'UPDATE users SET calibrated_at = COALESCE(calibrated_at, ?), updated_at = ? WHERE id = ?', [now, now, userId]);
  const user = await one<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [userId]);
  if (!user) throw new AppError('NOT_FOUND', 404, 'Account not found.');
  return toUserDTO(user);
}

/** For tests and internal use: all sessions for a user. */
export async function listSessionHashes(db: Client, userId: string): Promise<string[]> {
  const rows = await all<{ token_hash: string }>(db, 'SELECT token_hash FROM sessions WHERE user_id = ?', [userId]);
  return rows.map((r) => r.token_hash);
}
