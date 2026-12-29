import Link from 'next/link';

export function Wordmark({
  href = '/',
  size = 'md',
  className = '',
}: {
  href?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const sizeClass = size === 'lg' ? 'text-[2.7rem]' : size === 'sm' ? 'text-[1.55rem]' : 'text-[1.95rem]';
  return (
    <Link
      href={href}
      aria-label="OneMore — home"
      className={`inline-flex shrink-0 items-start font-display font-black uppercase leading-none tracking-[0.015em] ${sizeClass} ${className}`}
    >
      <span className="text-chalk">ONE</span>
      <span className="text-chalk">MORE</span>
      <span className="ml-[0.12em] mt-[0.08em] font-display text-[0.36em] font-extrabold leading-none tracking-normal text-amber">+1</span>
    </Link>
  );
}
