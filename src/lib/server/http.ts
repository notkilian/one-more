import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import type { Client } from '@libsql/client';
import { SESSION_COOKIE, ipHashFor, readSession } from './auth';
import { AppError } from './errors';
import type { SessionRow, UserRow } from './rows';
import { getDb } from './db';
import { serverNow } from './time';

const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: NO_STORE });
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof AppError) {
    return json({ error: { code: error.code, message: error.message, details: error.details } }, error.status);
  }
  console.error('[api] Unhandled error:', error);
  return json({ error: { code: 'INTERNAL', message: 'Something went wrong on the server. Try again.' } }, 500);
}

type Handler = (request: NextRequest) => Promise<NextResponse>;

export function api(handler: Handler): Handler {
  return async (request: NextRequest) => {
    try {
      return await handler(request);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export function getClientIp(request: Request): string {
  // Use the right-most X-Forwarded-For entry: that is the address appended by
  // the reverse proxy closest to OneMore. Earlier entries are supplied by the
  // client and can be spoofed. Configure the proxy to overwrite or append the
  // header (Caddy and nginx `$proxy_add_x_forwarded_for` both do).
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const hops = forwarded
      .split(',')
      .map((hop) => hop.trim())
      .filter(Boolean);
    if (hops.length > 0) return hops[hops.length - 1].slice(0, 80);
  }
  const real = request.headers.get('x-real-ip');
  if (real) return real.trim().slice(0, 80);
  return 'unknown';
}

export async function requestMeta(request: Request, db: Client): Promise<{ ipHash: string; userAgent: string; ip: string }> {
  const ip = getClientIp(request);
  const ipHash = await ipHashFor(ip, db);
  return { ip, ipHash, userAgent: (request.headers.get('user-agent') ?? '').slice(0, 300) };
}

/**
 * Reject cross-origin state-changing requests. Browsers send Origin on fetch
 * POST/PATCH/DELETE; non-browser clients without Origin still need the
 * session cookie and pass the same-site cookie rules.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get('origin');
  if (!origin) return;
  // Some reverse proxies rewrite Host/X-Forwarded-Host to an internal address.
  // Deployments behind such a proxy can list their public origins explicitly.
  const extraOrigins = (process.env.ONEMORE_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (extraOrigins.includes(origin)) return;
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  const protoHeader = request.headers.get('x-forwarded-proto');
  const proto = protoHeader ? protoHeader.split(',')[0].trim() : new URL(request.url).protocol.replace(':', '');
  if (!host || origin !== `${proto}://${host}`) {
    throw new AppError('BAD_ORIGIN', 403, 'This request was blocked because its origin did not match.');
  }
}

export async function readJson(request: Request): Promise<unknown> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new AppError('BAD_CONTENT_TYPE', 415, 'Send JSON with Content-Type: application/json.');
  }
  try {
    return await request.json();
  } catch {
    throw new AppError('BAD_JSON', 400, 'The request body is not valid JSON.');
  }
}

export async function getSession(db?: Client): Promise<{ session: SessionRow; user: UserRow; token: string } | null> {
  const client = db ?? (await getDb());
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  const result = await readSession(client, token, serverNow());
  if (!result || !token) return null;
  return { ...result, token };
}

export async function requireSession(db?: Client): Promise<{ session: SessionRow; user: UserRow; token: string }> {
  const session = await getSession(db);
  if (!session) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return session;
}

export function isSecureRequest(request: Request): boolean {
  const proto = request.headers.get('x-forwarded-proto');
  if (proto) return proto.split(',')[0].trim() === 'https';
  return new URL(request.url).protocol === 'https:';
}

export function setSessionCookie(response: NextResponse, request: Request, token: string, expiresAt: number): void {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(request),
    path: '/',
    maxAge: Math.max(1, Math.floor((expiresAt - serverNow()) / 1000)),
  });
}

export function clearSessionCookie(response: NextResponse, request: Request): void {
  response.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(request),
    path: '/',
    maxAge: 0,
  });
}
