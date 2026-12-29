import Link from 'next/link';
import { Wordmark } from '@/components/Wordmark';

export default function NotFound() {
  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <Wordmark href="/" size="md" />
      <p className="score-label mt-12 text-amber">404</p>
      <h1 className="display-title mt-3 text-[clamp(3.2rem,10vw,6rem)] uppercase">Out of bounds.</h1>
      <p className="mt-4 max-w-[38ch] text-muted">
        This page does not exist, or the account behind it changed its @tag.
      </p>
      <Link href="/" className="btn btn-primary mt-7">
        Back to OneMore
      </Link>
    </main>
  );
}
