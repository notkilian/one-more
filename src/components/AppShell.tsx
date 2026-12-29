'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Avatar } from '@/components/Avatar';
import { Wordmark } from '@/components/Wordmark';
import { FlagIcon, FriendsIcon, HomeIcon, UserIcon } from '@/components/Icons';
import type { UserDTO } from '@/lib/types';

const NAV = [
  { href: '/dashboard', label: 'Home', icon: HomeIcon },
  { href: '/friends', label: 'Friends', icon: FriendsIcon },
  { href: '/challenge', label: 'Challenge', icon: FlagIcon },
  { href: '/profile', label: 'Profile', icon: UserIcon },
] as const;

function isActive(pathname: string, href: string): boolean {
  if (href === '/profile') return pathname === '/profile' || pathname.startsWith('/u/');
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({
  user,
  pendingFriendRequests,
  children,
}: {
  user: UserDTO;
  pendingFriendRequests: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b border-line bg-ink/90 backdrop-blur-md">
        <div className="wrap flex h-[66px] items-center justify-between gap-4 md:h-[76px]">
          <Wordmark href="/dashboard" />

          <nav className="hidden h-full items-center gap-1 md:flex" aria-label="Main">
            {NAV.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex h-full items-center gap-2 px-4 text-[0.93rem] font-medium transition-colors ${
                    active ? 'text-chalk' : 'text-muted hover:text-chalk'
                  }`}
                >
                  {item.label}
                  {item.href === '/friends' && pendingFriendRequests > 0 ? (
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber px-1.5 font-display text-[0.8rem] font-bold leading-none text-ink">
                      {pendingFriendRequests}
                    </span>
                  ) : null}
                  {active ? <span className="absolute bottom-0 left-1/2 h-[2px] w-6 -translate-x-1/2 rounded-full bg-amber" aria-hidden="true" /> : null}
                </Link>
              );
            })}
          </nav>

          <Link href="/profile" className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-1 transition-opacity hover:opacity-90" aria-label="Open your profile">
            <span className="hidden text-right leading-tight xl:block">
              <span className="block max-w-[160px] truncate text-[0.86rem] font-semibold text-chalk">{user.displayName}</span>
              <span className="block text-[0.76rem] text-muted">@{user.tag}</span>
            </span>
            <Avatar avatar={user.avatar} name={user.displayName} size={38} />
          </Link>
        </div>
      </header>

      <main id="main" className="flex-1 pb-28 md:pb-14">
        {children}
      </main>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-[#0a0e13]/95 backdrop-blur-md md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        aria-label="Main"
      >
        <div className="grid h-[64px] grid-cols-4">
          {NAV.map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 text-[0.68rem] font-medium leading-none transition-colors ${
                  active ? 'text-chalk' : 'text-muted'
                }`}
              >
                {active ? <span className="absolute top-0 h-[2px] w-7 rounded-full bg-amber" aria-hidden="true" /> : null}
                <span className="relative">
                  <Icon size={21} className={active ? 'text-cobalt' : ''} />
                  {item.href === '/friends' && pendingFriendRequests > 0 ? (
                    <span className="absolute -right-2.5 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber px-1 font-display text-[0.7rem] font-bold leading-none text-ink">
                      {pendingFriendRequests}
                    </span>
                  ) : null}
                </span>
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
