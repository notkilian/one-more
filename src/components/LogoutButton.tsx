'use client';

import { useState } from 'react';
import { LogoutIcon } from '@/components/Icons';

async function detachRemindersFromThisDevice(): Promise<void> {
  // Shared browsers: do not keep receiving the previous account's reminders.
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1500)),
    ]);
    if (!registration) return;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return;
    await fetch('/api/push/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    }).catch(() => undefined);
    await subscription.unsubscribe().catch(() => undefined);
  } catch {
    // Reminders are best-effort here; never block logout.
  }
}

export function LogoutButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function logout() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await detachRemindersFromThisDevice();
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok && response.status !== 401) {
        setError('Could not log out. Try again.');
        setBusy(false);
        return;
      }
      window.location.assign('/');
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" onClick={() => void logout()} disabled={busy} className="btn btn-ghost btn-sm">
        {busy ? <span className="spinner" aria-hidden="true" /> : <LogoutIcon size={16} />}
        {busy ? 'Logging out…' : 'Log out on this device'}
      </button>
      {error ? (
        <p className="mt-2 text-[0.8rem] text-[#ffaaa4]" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
