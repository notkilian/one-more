'use client';

import { useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { ChallengeSort } from '@/lib/types';

const OPTIONS: Array<{ value: ChallengeSort; label: string }> = [
  { value: 'lastDay', label: 'Last completed day' },
  { value: 'streak', label: 'Current streak' },
  { value: 'total', label: 'Total push-ups' },
];

export function ChallengeSortSelect({ value }: { value: ChallengeSort }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  function change(next: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (next === 'lastDay') params.delete('sort');
    else params.set('sort', next);
    const query = params.toString();
    startTransition(() => {
      router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
    });
  }

  return (
    <label className={`flex items-center gap-2.5 ${pending ? 'opacity-60' : ''}`}>
      <span className="score-label shrink-0 text-[0.82rem]">Sort by</span>
      <span className="relative">
        <select
          value={value}
          onChange={(event) => change(event.target.value)}
          className="h-[44px] appearance-none rounded-full border border-line-strong bg-ink pl-4 pr-9 text-[0.86rem] font-semibold text-chalk outline-none transition-colors hover:border-[#4a5a6d] focus-visible:border-cobalt"
          aria-label="Sort players"
        >
          {OPTIONS.map((option) => (
            <option key={option.value} value={option.value} className="bg-ink text-chalk">
              {option.label}
            </option>
          ))}
        </select>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-muted"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </span>
    </label>
  );
}
