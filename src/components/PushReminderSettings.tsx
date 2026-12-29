'use client';

import { useEffect, useState } from 'react';
import { BellIcon } from '@/components/Icons';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

export function PushReminderSettings() {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState<'enable' | 'disable' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      const ok =
        typeof window !== 'undefined' &&
        'serviceWorker' in navigator &&
        'PushManager' in window &&
        'Notification' in window &&
        window.isSecureContext;
      if (!ok) {
        if (!cancelled) setSupported(false);
        return;
      }
      if (!cancelled) {
        setSupported(true);
        setPermission(Notification.permission);
      }
      try {
        const registration = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
        ]);
        if (!registration) return;
        const existing = await registration.pushManager.getSubscription();
        if (!cancelled) setSubscribed(Boolean(existing));
      } catch {
        // The enable button will surface any real error.
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  async function enable() {
    if (busy) return;
    setBusy('enable');
    setError(null);
    setMessage(null);
    try {
      let currentPermission = Notification.permission;
      if (currentPermission === 'default') {
        currentPermission = await Notification.requestPermission();
        setPermission(currentPermission);
      }
      if (currentPermission !== 'granted') {
        setError(
          currentPermission === 'denied'
            ? 'Notifications are blocked for this site. Allow them in your browser’s site settings, then try again.'
            : 'Reminders need notification permission. Your browser did not grant it.',
        );
        return;
      }

      const configResponse = await fetch('/api/push/config', { cache: 'no-store' });
      const config = (await configResponse.json().catch(() => null)) as
        | { publicKey?: string; error?: { message?: string } }
        | null;
      if (!configResponse.ok || !config?.publicKey) {
        setError(config?.error?.message ?? 'Push reminders are not configured on the server right now.');
        return;
      }

      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 6000)),
      ]);
      if (!registration) {
        setError('The service worker is not active yet. Reload the page and try again.');
        return;
      }

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(config.publicKey),
        });
      }
      const payload = subscription.toJSON();
      if (!payload.endpoint || !payload.keys?.p256dh || !payload.keys?.auth) {
        throw new Error('The browser returned an incomplete push subscription.');
      }
      const response = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: payload.endpoint, keys: { p256dh: payload.keys.p256dh, auth: payload.keys.auth } }),
      });
      const data = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) {
        await subscription.unsubscribe().catch(() => undefined);
        setError(data?.error?.message ?? 'The server could not save this device for reminders.');
        return;
      }
      setSubscribed(true);
      setMessage('Reminders are on for this device.');
    } catch (err) {
      const name = (err as { name?: string })?.name;
      if (name === 'NotAllowedError') {
        setError('Notifications are blocked for this site. Allow them in your browser’s site settings, then try again.');
      } else if (name === 'AbortError' || name === 'InvalidStateError') {
        setError('The browser could not register this device for push messages. Try again, or reinstall the app.');
      } else {
        setError('Could not turn reminders on. Check your connection and try again.');
      }
    } finally {
      setBusy(null);
    }
  }

  async function disable() {
    if (busy) return;
    setBusy('disable');
    setError(null);
    setMessage(null);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        const response = await fetch('/api/push/unsubscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        const data = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
        if (!response.ok) {
          setError(data?.error?.message ?? 'The server could not remove this device. Try again.');
          return;
        }
        await subscription.unsubscribe();
      }
      setSubscribed(false);
      setMessage('Reminders are off for this device.');
    } catch {
      setError('Could not turn reminders off. Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  }

  const blocked = permission === 'denied';

  return (
    <section className="panel-flat p-5" aria-labelledby="reminders-title">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-ink text-amber">
          <BellIcon size={19} />
        </span>
        <div className="min-w-0">
          <h3 id="reminders-title" className="font-display text-[1.35rem] font-bold uppercase leading-none tracking-[0.06em] text-chalk">
            Reminders
          </h3>
          <p className="mt-2 text-[0.86rem] leading-relaxed text-muted">
            At most three per day, and only while today&apos;s target is still open: morning, afternoon and the last hour
            before midnight (UTC+01:00).
          </p>
        </div>
      </div>

      <div className="mt-4 border-t border-line pt-4">
        {supported === null ? (
          <p className="text-[0.84rem] text-muted">Checking this browser…</p>
        ) : !supported ? (
          <div>
            <p className="inline-flex items-center gap-2 text-[0.86rem] font-semibold text-chalk">
              <span className="h-2 w-2 rounded-full bg-[#55616e]" aria-hidden="true" />
              Not available here
            </p>
            <p className="mt-2 text-[0.82rem] leading-relaxed text-muted">
              This browser does not offer Web Push in this context. On iPhone and iPad, add OneMore to your Home Screen
              first, then turn reminders on inside the installed app. Reminders also need HTTPS.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="inline-flex items-center gap-2 text-[0.86rem] font-semibold text-chalk">
                <span
                  className={`h-2 w-2 rounded-full ${subscribed ? 'bg-turf' : blocked ? 'bg-danger' : 'bg-[#55616e]'}`}
                  aria-hidden="true"
                />
                {subscribed ? 'On for this device' : blocked ? 'Blocked in browser settings' : 'Off for this device'}
              </p>
              {subscribed ? (
                <button type="button" onClick={() => void disable()} disabled={busy !== null} className="btn btn-ghost btn-sm">
                  {busy === 'disable' ? <span className="spinner" aria-hidden="true" /> : null}
                  {busy === 'disable' ? 'Turning off…' : 'Turn off reminders'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void enable()}
                  disabled={busy !== null || blocked}
                  className="btn btn-amber btn-sm"
                >
                  {busy === 'enable' ? <span className="spinner" aria-hidden="true" /> : <BellIcon size={15} />}
                  {busy === 'enable' ? 'Turning on…' : 'Turn on reminders'}
                </button>
              )}
            </div>
            <p className="mt-3 text-[0.8rem] leading-relaxed text-muted">
              Reminders use your browser&apos;s push service and are delivered by OneMore&apos;s server. Delivery depends on
              your browser, device settings and connection.
            </p>
          </>
        )}

        {error ? (
          <div className="form-error mt-3" role="alert">
            {error}
          </div>
        ) : null}
        {message ? (
          <p className="form-success mt-3" role="status">
            {message}
          </p>
        ) : null}
      </div>
    </section>
  );
}
