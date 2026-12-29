'use client';

import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { CalendarDayStatus, ProfileData } from '@/lib/types';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const CELL_STYLES: Record<CalendarDayStatus, string> = {
  completed: 'bg-turf text-[#062414]',
  missed: 'bg-[#ff5b52]/35 text-[#ffc4c0]',
  eliminated: 'bg-[#3c1b1e] text-[#ff8b84]',
  current: 'bg-amber/20 text-amber ring-1 ring-inset ring-amber',
  upcoming: 'bg-[#141a21] text-[#55616e]',
};

const STATUS_LABELS: Record<CalendarDayStatus, string> = {
  completed: 'target reached',
  missed: 'missed',
  eliminated: 'lost after elimination',
  current: 'today, still open',
  upcoming: 'upcoming',
};

function dateLabel(year: number, day: number): string {
  const date = new Date(Date.UTC(year, 0, day));
  return `${MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

export function ProfileCalendar({ calendar, year }: { calendar: ProfileData['calendar']; year: number }) {
  const byDay = useMemo(() => new Map(calendar.map((entry) => [entry.day, entry])), [calendar]);
  const blocks = useMemo(() => {
    const result: Array<{
      name: string;
      days: number;
      completed: number;
      cells: Array<{ dayOfMonth: number; entry: ProfileData['calendar'][number] } | null>;
    }> = [];

    let cursor = 1;
    for (let month = 0; month < 12; month++) {
      const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      const firstWeekday = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
      const cells: Array<{ dayOfMonth: number; entry: ProfileData['calendar'][number] } | null> = [];
      for (let i = 0; i < firstWeekday; i++) cells.push(null);
      let completed = 0;
      for (let dom = 1; dom <= daysInMonth; dom++) {
        const entry = byDay.get(cursor);
        if (entry?.status === 'completed') completed += 1;
        if (entry) cells.push({ dayOfMonth: dom, entry });
        cursor += 1;
      }
      result.push({ name: MONTH_NAMES[month], days: daysInMonth, completed, cells });
    }
    return result;
  }, [byDay, year]);

  const daysInYear = calendar.length;
  const currentEntry = calendar.find((entry) => entry.status === 'current');
  const lastCompleted = [...calendar].reverse().find((entry) => entry.status === 'completed');
  const initialDay = Math.min(daysInYear, Math.max(1, currentEntry?.day ?? lastCompleted?.day ?? 1));
  const [focusDay, setFocusDay] = useState(initialDay);
  const [selectedDay, setSelectedDay] = useState(initialDay);
  const buttonRefs = useRef(new Map<number, HTMLButtonElement>());

  const detail = byDay.get(selectedDay) ?? calendar[Math.max(0, daysInYear - 1)];
  const tabbableDay = byDay.has(focusDay) ? focusDay : initialDay;

  const focusCell = (day: number) => {
    const next = Math.min(daysInYear, Math.max(1, day));
    setFocusDay(next);
    setSelectedDay(next);
    buttonRefs.current.get(next)?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    const dayAttr = target?.dataset.day;
    if (!dayAttr) return;
    const current = Number(dayAttr);
    if (!Number.isFinite(current)) return;
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = current + 1;
    else if (event.key === 'ArrowLeft') next = current - 1;
    else if (event.key === 'ArrowDown') next = current + 7;
    else if (event.key === 'ArrowUp') next = current - 7;
    else if (event.key === 'Home') next = 1;
    else if (event.key === 'End') next = daysInYear;
    if (next === null) return;
    event.preventDefault();
    focusCell(next);
  };

  const completedCount = calendar.filter((entry) => entry.status === 'completed').length;
  const missedCount = calendar.filter((entry) => entry.status === 'missed' || entry.status === 'eliminated').length;

  return (
    <div>
      <div
        className="grid grid-cols-2 gap-x-5 gap-y-6 sm:grid-cols-3 sm:gap-x-7 sm:gap-y-7 xl:grid-cols-4"
        role="group"
        aria-label={`Challenge calendar for ${year}: ${completedCount} days completed, ${missedCount} days missed or lost. Use the arrow keys to move between days and read each day below.`}
        onKeyDown={handleKeyDown}
      >
        {blocks.map((block) => (
          <div key={block.name}>
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <span className="font-display text-[0.98rem] font-bold uppercase leading-none tracking-[0.1em] text-chalk">{block.name}</span>
              <span className="text-[0.72rem] tabular-nums text-muted">{block.completed}/{block.days}</span>
            </div>
            <div className="grid grid-cols-7 gap-[3px]">
              {block.cells.map((cell, index) => {
                if (!cell) return <span key={`pad-${index}`} aria-hidden="true" className="aspect-square" />;
                const { entry, dayOfMonth } = cell;
                const isToday = entry.status === 'current';
                const isSelected = detail.day === entry.day;
                const label = `Day ${entry.day} (${block.name} ${dayOfMonth}): ${entry.completed}/${entry.target} push-ups, ${STATUS_LABELS[entry.status]}`;
                return (
                  <button
                    key={entry.day}
                    type="button"
                    data-day={entry.day}
                    ref={(node) => {
                      if (node) buttonRefs.current.set(entry.day, node);
                      else buttonRefs.current.delete(entry.day);
                    }}
                    tabIndex={entry.day === tabbableDay ? 0 : -1}
                    aria-label={label}
                    aria-current={isToday ? 'date' : undefined}
                    title={label}
                    onFocus={() => {
                      setFocusDay(entry.day);
                      setSelectedDay(entry.day);
                    }}
                    onClick={() => {
                      setFocusDay(entry.day);
                      setSelectedDay(entry.day);
                    }}
                    onMouseEnter={() => setSelectedDay(entry.day)}
                    className={`flex aspect-square cursor-pointer items-center justify-center rounded-[3px] text-[0.52rem] font-semibold leading-none tabular-nums focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber focus-visible:ring-offset-1 focus-visible:ring-offset-ink sm:text-[0.56rem] ${CELL_STYLES[entry.status]} ${
                      isToday ? 'font-bold' : ''
                    } ${isSelected ? 'ring-1 ring-chalk/70' : ''}`}
                  >
                    {dayOfMonth}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <p
        className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-line bg-ink/50 px-3.5 py-2.5 text-[0.85rem] text-[#c0c8d1]"
        aria-live="polite"
      >
        <span className="font-display text-[0.95rem] font-bold uppercase tracking-[0.08em] text-chalk">Day {detail.day}</span>
        <span className="text-muted">{dateLabel(year, detail.day)}</span>
        <span aria-hidden="true" className="text-muted/50">
          ·
        </span>
        <span className="font-semibold text-chalk">
          {detail.completed}/{detail.target} push-ups
        </span>
        <span aria-hidden="true" className="text-muted/50">
          ·
        </span>
        <span>{STATUS_LABELS[detail.status]}</span>
      </p>
    </div>
  );
}
