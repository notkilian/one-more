'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Avatar } from '@/components/Avatar';
import { CheckIcon, PlusIcon, SearchIcon } from '@/components/Icons';
import type { UserSearchResult } from '@/lib/types';

export function FriendSearch() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const clean = query.trim().replace(/^@+/, '').toLowerCase();
  const canSearch = clean.length >= 2;

  useEffect(() => {
    if (!canSearch) {
      setResults([]);
      setSearched(false);
      setSearching(false);
      setError(null);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    setError(null);
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/friends/search?q=${encodeURIComponent(clean)}`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        const data = (await response.json().catch(() => null)) as
          | { results?: UserSearchResult[]; error?: { message?: string } }
          | null;
        if (!response.ok || !data?.results) {
          setError(data?.error?.message ?? 'Search failed. Try again.');
          setResults([]);
        } else {
          setResults(data.results);
        }
        setSearched(true);
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setError('Could not reach the server. Check your connection and try again.');
        }
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 300);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [clean, canSearch, refreshKey]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSearch) {
      setError('Type at least two characters of a @tag.');
      inputRef.current?.focus();
      return;
    }
    setRefreshKey((value) => value + 1);
  }

  async function act(path: string, body: Record<string, unknown>, id: string) {
    if (busyId) return;
    setBusyId(id);
    setError(null);
    try {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) {
        setError(data?.error?.message ?? 'That action did not work. Try again.');
        return;
      }
      setRefreshKey((value) => value + 1);
      router.refresh();
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <form onSubmit={handleSubmit} role="search" noValidate>
        <label htmlFor="friend-search" className="sr-only">
          Search players by @tag
        </label>
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[0.98rem] font-semibold text-muted" aria-hidden="true">
              @
            </span>
            <input
              ref={inputRef}
              id="friend-search"
              type="search"
              inputMode="text"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="tag"
              value={query}
              onChange={(event) => setQuery(event.target.value.replace(/^@+/, '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20))}
              className="field-input h-[48px] pl-7"
              aria-describedby="friend-search-hint"
            />
          </div>
          <button type="submit" className="btn btn-primary h-[48px] min-h-0 shrink-0 px-4" aria-label="Search players">
            <SearchIcon size={18} />
            <span className="hidden sm:inline">Search</span>
          </button>
        </div>
        <p id="friend-search-hint" className="field-hint">
          {clean.length === 0
            ? 'Find players by their @tag. At least two characters.'
            : clean.length < 2
              ? 'Type one more character.'
              : searching
                ? 'Searching players…'
                : `Searching for @${clean}`}
        </p>
      </form>

      {error ? (
        <div className="form-error mt-3" role="alert">
          {error}
        </div>
      ) : null}

      {searched && !searching && results.length === 0 && canSearch && !error ? (
        <div className="mt-4 rounded-2xl border border-line bg-ink/50 px-4 py-4 text-[0.88rem] leading-relaxed text-muted">
          No player with a tag starting <span className="font-semibold text-chalk">@{clean}</span> yet. Check the
          spelling, or ask them for their exact tag.
        </div>
      ) : null}

      {results.length > 0 ? (
        <ul className="mt-4 space-y-2" aria-label="Search results">
          {results.map((result) => (
            <li key={result.id} className="flex items-center gap-3 rounded-2xl border border-line bg-ink/50 p-2.5">
              <Avatar avatar={result.avatar} name={result.displayName} size={40} />
              <div className="min-w-0 flex-1">
                <Link href={`/u/${result.tag}`} className="block truncate text-[0.92rem] font-semibold leading-tight text-chalk hover:underline">
                  {result.displayName}
                </Link>
                <p className="truncate text-[0.79rem] text-muted">@{result.tag}</p>
              </div>
              {result.relation === 'none' ? (
                <button
                  type="button"
                  onClick={() => void act('/api/friends/request', { userId: result.id }, result.id)}
                  disabled={busyId !== null}
                  className="btn btn-primary btn-sm min-h-[36px] shrink-0 px-3"
                >
                  {busyId === result.id ? <span className="spinner" aria-hidden="true" /> : <PlusIcon size={15} />}
                  Add friend
                </button>
              ) : result.relation === 'incoming' ? (
                <button
                  type="button"
                  onClick={() => {
                    if (result.friendshipId) void act('/api/friends/respond', { friendshipId: result.friendshipId, action: 'accept' }, result.id);
                  }}
                  disabled={busyId !== null || !result.friendshipId}
                  className="btn btn-ghost btn-sm min-h-[36px] shrink-0 px-3"
                >
                  {busyId === result.id ? <span className="spinner" aria-hidden="true" /> : <CheckIcon size={15} />}
                  Accept
                </button>
              ) : result.relation === 'outgoing' ? (
                <span className="shrink-0 rounded-full border border-line px-2.5 py-1.5 text-[0.75rem] font-medium leading-none text-muted">
                  Request sent
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-turf/35 px-2.5 py-1.5 text-[0.75rem] font-medium leading-none text-[#8cebb8]">
                  <CheckIcon size={13} />
                  Friends
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
