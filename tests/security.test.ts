import { describe, expect, it } from 'vitest';
import { isAllowedPushEndpoint } from '@/lib/server/push';

describe('push endpoint allowlist', () => {
  it('accepts endpoints of the major browser push services', () => {
    expect(isAllowedPushEndpoint(new URL('https://fcm.googleapis.com/fcm/send/abc'))).toBe(true);
    expect(isAllowedPushEndpoint(new URL('https://jmt17.google.com/fcm/send/abc'))).toBe(true);
    expect(isAllowedPushEndpoint(new URL('https://updates.push.services.mozilla.com/wpush/v2/abc'))).toBe(true);
    expect(isAllowedPushEndpoint(new URL('https://web.push.apple.com/abc'))).toBe(true);
    expect(isAllowedPushEndpoint(new URL('https://wns2-bl2p.notify.windows.com/w/?token=abc'))).toBe(true);
  });

  it('rejects other hosts, non-default ports, credentials and plain HTTP', () => {
    expect(isAllowedPushEndpoint(new URL('https://example.com/push'))).toBe(false);
    expect(isAllowedPushEndpoint(new URL('https://fcm.googleapis.com.evil.test/x'))).toBe(false);
    expect(isAllowedPushEndpoint(new URL('https://fcm.googleapis.com:8443/x'))).toBe(false);
    expect(isAllowedPushEndpoint(new URL('https://user:pass@fcm.googleapis.com/x'))).toBe(false);
    expect(isAllowedPushEndpoint(new URL('http://fcm.googleapis.com/x'))).toBe(false);
  });
});
