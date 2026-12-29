import type { Client } from '@libsql/client';
import { generateVAPIDKeys, sendNotification, setVapidDetails } from 'web-push';
import { zonedParts } from '@/lib/challenge';
import { all, one, run, withWriteTx, type Queryable } from './db';
import { AppError } from './errors';
import { ensureChallengeState } from './challenge-service';
import type { UserRow } from './rows';
import { parseInput, pushSubscribeSchema, pushUnsubscribeSchema } from './validation';

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

async function getVapidKeys(q: Queryable): Promise<VapidKeys> {
  const envPublic = process.env.VAPID_PUBLIC_KEY;
  const envPrivate = process.env.VAPID_PRIVATE_KEY;
  if (envPublic && envPrivate) {
    return { publicKey: envPublic, privateKey: envPrivate };
  }
  const existing = await one<{ value: string }>(q, 'SELECT value FROM settings WHERE key = ?', ['vapid_keys']);
  if (existing?.value) {
    try {
      const parsed = JSON.parse(existing.value) as VapidKeys;
      if (parsed.publicKey && parsed.privateKey) return parsed;
    } catch {
      // Fall through and generate a fresh pair.
    }
  }
  const generated = generateVAPIDKeys();
  await run(q, 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING', ['vapid_keys', JSON.stringify(generated)]);
  const stored = await one<{ value: string }>(q, 'SELECT value FROM settings WHERE key = ?', ['vapid_keys']);
  if (stored?.value) {
    try {
      const parsed = JSON.parse(stored.value) as VapidKeys;
      if (parsed.publicKey && parsed.privateKey) return parsed;
    } catch {
      // ignore and return generated below
    }
  }
  return generated;
}

export async function getVapidPublicKey(db: Client): Promise<string> {
  return (await getVapidKeys(db)).publicKey;
}

// Only endpoints operated by the major browser push services are accepted.
// The reminder cron sends server-side requests to this URL, so arbitrary hosts
// must never be stored (SSRF protection).
const PUSH_ENDPOINT_HOSTS = [
  /^fcm\.googleapis\.com$/i, // Chrome, Chromium, Edge (FCM)
  /^jmt\d+\.google\.com$/i, // Chrome, Chromium (newer FCM endpoints)
  /^android\.googleapis\.com$/i, // Older Android / Chrome (FCM)
  /(^|\.)push\.services\.mozilla\.com$/i, // Firefox
  /^web\.push\.apple\.com$/i, // Safari (macOS / iOS Home Screen app)
  /(^|\.)notify\.windows\.com$/i, // Edge legacy (WNS)
];

export function isAllowedPushEndpoint(endpointUrl: URL): boolean {
  if (endpointUrl.protocol !== 'https:' || endpointUrl.port !== '' || endpointUrl.username !== '' || endpointUrl.password !== '') {
    return false;
  }
  return PUSH_ENDPOINT_HOSTS.some((pattern) => pattern.test(endpointUrl.hostname));
}

export async function savePushSubscription(
  db: Client,
  userId: string,
  rawInput: unknown,
  userAgent: string,
  now: number,
): Promise<{ subscribed: boolean }> {
  const input = parseInput(pushSubscribeSchema, rawInput);
  let endpointUrl: URL;
  try {
    endpointUrl = new URL(input.endpoint);
  } catch {
    throw new AppError('VALIDATION', 400, 'Push endpoint is not a valid URL.');
  }
  if (!isAllowedPushEndpoint(endpointUrl)) {
    throw new AppError('VALIDATION', 400, 'Push endpoint is not from a supported browser push service.');
  }
  const id = crypto.randomUUID();
  await run(
    db,
    `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET
       user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
       user_agent = excluded.user_agent, created_at = excluded.created_at`,
    [id, userId, input.endpoint, input.keys.p256dh, input.keys.auth, userAgent.slice(0, 300), now],
  );
  return { subscribed: true };
}

export async function removePushSubscription(db: Client, userId: string, rawInput: unknown): Promise<{ subscribed: boolean }> {
  const input = parseInput(pushUnsubscribeSchema, rawInput);
  await run(db, 'DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?', [userId, input.endpoint]);
  return { subscribed: false };
}

type ReminderKind = 'morning' | 'afternoon' | 'final';

interface SubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export function reminderKindForHour(hourUtcPlus1: number): ReminderKind | null {
  if (hourUtcPlus1 >= 8 && hourUtcPlus1 < 12) return 'morning';
  if (hourUtcPlus1 >= 14 && hourUtcPlus1 < 18) return 'afternoon';
  if (hourUtcPlus1 === 23) return 'final';
  return null;
}

function reminderCopy(kind: ReminderKind, day: number, target: number, remaining: number): { title: string; body: string } {
  if (kind === 'morning') {
    return {
      title: 'Your daily reps are waiting.',
      body: `Day ${day}: ${remaining} of ${target} push-ups still to go.`,
    };
  }
  if (kind === 'afternoon') {
    return {
      title: "Don't forget today's challenge.",
      body: `${remaining} push-ups left to keep your streak alive on day ${day}.`,
    };
  }
  return {
    title: 'Time is running out.',
    body: `Day ${day} closes at midnight. ${remaining} push-ups left.`,
  };
}

export interface NotificationRunResult {
  kind: ReminderKind | null;
  usersConsidered: number;
  sent: number;
  failed: number;
  removed: number;
}

/**
 * Send at most one reminder per user, day and time window. Windows are in the
 * fixed challenge timezone (morning 08–12, afternoon 14–18, final hour 23).
 * Safe to call every 15 minutes: notification_log makes each window idempotent.
 */
export async function runNotificationWindow(db: Client, now: number): Promise<NotificationRunResult> {
  const ctx = await ensureChallengeState(db, now);
  const hour = zonedParts(now).hour;
  const kind = reminderKindForHour(hour);
  const empty: NotificationRunResult = { kind, usersConsidered: 0, sent: 0, failed: 0, removed: 0 };
  if (!kind || ctx.phase !== 'ACTIVE') return empty;

  const anySubscriptions = await one<{ count: number }>(db, 'SELECT COUNT(*) AS count FROM push_subscriptions');
  if (!anySubscriptions || anySubscriptions.count === 0) return empty;

  const candidates = await all<UserRow & { today_completed: number | null }>(
    db,
    `SELECT u.*, p.completed_repetitions AS today_completed
     FROM users u
     LEFT JOIN daily_progress p
       ON p.user_id = u.id AND p.challenge_year = u.challenge_year AND p.challenge_day = ?
     WHERE u.challenge_year = ? AND u.challenge_status IN ('ACTIVE', 'DAY_COMPLETED')`,
    [ctx.day, ctx.year],
  );

  const pending = candidates.filter((u) => {
    if (u.challenge_status === 'DAY_COMPLETED') return false;
    const completed = u.today_completed ?? 0;
    return completed < ctx.target;
  });
  empty.usersConsidered = pending.length;

  const keys = await getVapidKeys(db);
  setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:onemore@example.com', keys.publicKey, keys.privateKey);

  for (const user of pending) {
    const subscriptions = await all<SubscriptionRow>(db, 'SELECT * FROM push_subscriptions WHERE user_id = ?', [user.id]);
    if (subscriptions.length === 0) continue;

    const completed = user.today_completed ?? 0;
    const remaining = Math.max(1, ctx.target - completed);
    const copy = reminderCopy(kind, ctx.day, ctx.target, remaining);

    // Claim the (user, day, kind) slot atomically so overlapping runs do not
    // send duplicates.
    const claim = await withWriteTx(db, async (tx) => {
      const res = await run(
        tx,
        `INSERT INTO notification_log (user_id, challenge_year, challenge_day, kind, sent_at)
         VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id, challenge_year, challenge_day, kind) DO NOTHING`,
        [user.id, ctx.year, ctx.day, kind, now],
      );
      return res.rowsAffected > 0;
    });
    if (!claim) continue;

    for (const sub of subscriptions) {
      try {
        await sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify({ title: copy.title, body: copy.body, url: '/dashboard', tag: `onemore-${ctx.year}-${ctx.day}-${kind}` }),
          { TTL: 60 * 60, urgency: kind === 'final' ? 'high' : 'normal' },
        );
        empty.sent += 1;
      } catch (error) {
        const statusCode = (error as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await run(db, 'DELETE FROM push_subscriptions WHERE id = ?', [sub.id]);
          empty.removed += 1;
        } else {
          empty.failed += 1;
          console.warn('[push] Failed to deliver reminder:', statusCode ?? (error instanceof Error ? error.message : 'unknown error'));
        }
      }
    }
  }

  return empty;
}
