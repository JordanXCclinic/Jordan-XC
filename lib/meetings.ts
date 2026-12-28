/**
 * The meeting a runner's Home tab shows: the next one that has not finished.
 * One already under way still shows, so a family opening the app a few minutes
 * in still sees it.
 */
export function nextMeeting<S extends { starts_at: string; duration_minutes: number }>(
  slots: S[],
  now: Date = new Date()
): S | null {
  const upcoming = slots
    .filter((slot) => new Date(slot.starts_at).getTime() + slot.duration_minutes * 60_000 > now.getTime())
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
  return upcoming[0] ?? null;
}

/** Whether a meeting has started and not yet finished. */
export function meetingUnderway(
  slot: { starts_at: string; duration_minutes: number },
  now: Date = new Date()
): boolean {
  const start = new Date(slot.starts_at).getTime();
  return start <= now.getTime() && now.getTime() < start + slot.duration_minutes * 60_000;
}

/** "Today 7:00 PM", "Tomorrow 7:00 PM", "Thu 7:00 PM", or "Jan 8, 7:00 PM" past a week out. */
export function shortMeetingWhen(startsAt: string, now: Date = new Date()): string {
  const date = new Date(startsAt);
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const days = Math.round((startOfDay(date) - startOfDay(now)) / 86_400_000);
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Tomorrow ${time}`;
  if (days > 1 && days < 7) return `${date.toLocaleDateString(undefined, { weekday: 'short' })} ${time}`;
  return `${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${time}`;
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/**
 * The line under "Meet with Coach", so a family can tell before tapping
 * whether there is anything there: their next meeting, else how many times are
 * open, else that they can ask for one.
 */
export function meetingButtonHint(
  next: { starts_at: string; duration_minutes: number } | null,
  openCount: number,
  now: Date = new Date()
): string {
  if (next) {
    return meetingUnderway(next, now) ? 'Happening now' : `Next: ${shortMeetingWhen(next.starts_at, now)}`;
  }
  if (openCount === 1) return '1 open time';
  if (openCount > 1) return `${openCount} open times`;
  return 'Ask for a time';
}

/**
 * Open times grouped by day, earliest first, with a key per day for the day
 * filter. Days are the phone's own, so an evening time stays on its evening.
 */
export function groupByDay<S extends { starts_at: string }>(slots: S[]): { key: string; date: Date; slots: S[] }[] {
  const days = new Map<string, { key: string; date: Date; slots: S[] }>();
  for (const slot of [...slots].sort((a, b) => a.starts_at.localeCompare(b.starts_at))) {
    const date = new Date(slot.starts_at);
    const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
    const day = days.get(key) ?? { key, date, slots: [] };
    day.slots.push(slot);
    days.set(key, day);
  }
  return [...days.values()];
}

/** "Today", "Tomorrow", or "Thu, Dec 31": short enough for a chip. */
export function dayChipLabel(date: Date, now: Date = new Date()): string {
  const days = Math.round((startOfDay(date) - startOfDay(now)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
