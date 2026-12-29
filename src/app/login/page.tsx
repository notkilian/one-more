import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Wordmark } from '@/components/Wordmark';
import { RestoreForm } from '@/components/RestoreForm';
import { LockIcon } from '@/components/Icons';
import { getDb } from '@/lib/server/db';
import { getSession } from '@/lib/server/http';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Restore account' };

export default async function LoginPage() {
  const db = await getDb();
  const session = await getSession(db);
  if (session) redirect('/dashboard');

  return (
    <div className="min-h-dvh">
      <header className="wrap flex h-20 items-center justify-between">
        <Wordmark href="/" />
        <Link href="/register" className="btn btn-quiet btn-sm">
          Create account
        </Link>
      </header>

      <main id="main" className="wrap flex flex-col items-center pb-20 pt-6 sm:pt-12">
        <div className="w-full max-w-[620px]">
          <div className="mb-7 text-center">
            <p className="score-label text-amber">Lost your browser data or switched device?</p>
            <h1 className="display-title mt-3 text-[clamp(3.3rem,9vw,5.4rem)]">Restore account.</h1>
            <p className="mx-auto mt-4 max-w-[46ch] text-[1rem] leading-relaxed text-[#b9c2cc]">
              Enter your personal recovery code to open your account on this device. There is no password and no email
              reset. The code is the key.
            </p>
          </div>

          <div className="stage">
            <RestoreForm />
            <div className="mt-6 flex items-start gap-3 border-t border-line pt-5 text-[0.86rem] leading-relaxed text-muted">
              <LockIcon size={18} className="mt-0.5 shrink-0 text-cobalt" />
              <p>
                Codes are checked on the server, stored only as a hash, and protected by rate limiting. Repeated failed
                attempts are logged. A successful restore does not invalidate the code, so it keeps working on every
                device you own.
              </p>
            </div>
          </div>

          <p className="mt-6 text-center text-[0.9rem] text-muted">
            New to OneMore?{' '}
            <Link href="/register" className="link-underline font-medium text-chalk">
              Create an account
            </Link>
            .
          </p>
        </div>
      </main>
    </div>
  );
}
