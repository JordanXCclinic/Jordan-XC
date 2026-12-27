const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Workout days are stored 1–7, Monday first, matching how coaches write plans. */
export const PLAN_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export const planDayLabel = (day: number): string => PLAN_DAYS[day - 1] ?? '—';

export function formatDateTime(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatTime(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function formatDate(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/** "Jun 8" — a date inside the season, where the year goes without saying. */
export function formatShortDate(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatDayHeading(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  if (isSameDay(date, today)) return 'Today';
  if (isSameDay(date, tomorrow)) return 'Tomorrow';
  return `${DAY_NAMES[date.getDay()]}, ${date.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}`;
}

/**
 * "2026-10-02" for the day as the phone's own clock sees it.
 *
 * Not toISOString().slice(0, 10): that is the date in London, so a run logged
 * after 7 pm in Birmingham landed on tomorrow.
 */
export function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  );
}

/** "in 3 days", "2 hours ago" — used on announcements and meeting slots. */
export function formatRelative(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  const diffMs = date.getTime() - Date.now();
  const past = diffMs < 0;
  const minutes = Math.round(Math.abs(diffMs) / 60000);

  if (minutes < 1) return 'just now';
  if (minutes < 60) return past ? `${minutes}m ago` : `in ${minutes}m`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return past ? `${hours}h ago` : `in ${hours}h`;

  const days = Math.round(hours / 24);
  if (days < 7) return past ? `${days}d ago` : `in ${days}d`;

  return formatDate(date);
}

const pad = (value: number): string => String(value).padStart(2, '0');

export const toDateInput = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const toTimeInput = (date: Date): string => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

/**
 * Builds a Date in the device's own zone from typed parts. `new Date("...")` on
 * a bare date string is parsed as UTC, which would shift a practice by hours.
 */
export function parseLocalDateTime(dateInput: string, timeInput: string): Date | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateInput.trim());
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(timeInput.trim());
  if (!dateMatch || !timeMatch) return null;

  const [, year, month, day] = dateMatch;
  const [, hour, minute] = timeMatch;
  const parsed = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    0,
    0
  );
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** mm:ss from a stored duration, so athletes read splits the way they say them. */
export function formatDuration(seconds: number | null): string | null {
  if (seconds === null || seconds <= 0) return null;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`;
}

/**
 * A total time as the three wheels show it: 2730 → [0, 45, 30]. Hours stop at
 * 9, the most the hours wheel offers.
 */
export function splitDuration(total: number | null): [number, number, number] {
  const seconds = total && total > 0 ? Math.round(total) : 0;
  return [Math.min(9, Math.floor(seconds / 3600)), Math.floor((seconds % 3600) / 60), seconds % 60];
}

/**
 * Pace from a run's distance and time: "7:32 /mi". Worked out wherever a run is
 * shown rather than stored, so it can never disagree with the distance and time
 * it came from. Null when either is missing or not a real number.
 */
export function formatPace(
  miles: number | string | null | undefined,
  seconds: number | null | undefined
): string | null {
  const distance = Number(miles);
  if (!seconds || seconds <= 0 || !Number.isFinite(distance) || distance <= 0) return null;
  const perMile = Math.round(seconds / distance);
  // Anything slower than an hour a mile is a typo in the distance, not a pace.
  if (perMile >= 3600) return null;
  return `${Math.floor(perMile / 60)}:${pad(perMile % 60)} /mi`;
}

/**
 * What a workout with splits asks for: "6 × 800m splits", "6 splits", or for a
 * ladder "Ladder: 400 · 800 · 1200".
 */
export function splitsLabel(workout: {
  split_count: number | null;
  split_label: string | null;
  split_labels?: string[] | null;
}): string {
  if (workout.split_labels && workout.split_labels.length > 0) {
    if (isRepSets(workout.split_labels)) {
      return repGroups(workout.split_labels)
        .map((group) => `${group.count} × ${group.label}`)
        .join(', ');
    }
    return `Ladder: ${workout.split_labels.join(' · ')}`;
  }
  const count = workout.split_count ?? 0;
  return workout.split_label ? `${count} × ${workout.split_label} splits` : `${count} splits`;
}

/**
 * Rep times in order: "2:45 · 2:44 · 2:46". With a ladder's distances, each
 * time is named by its rep: "400 1:12 · 800 2:30".
 */
export function formatSplits(
  splits: number[] | null | undefined,
  labels?: string[] | null
): string | null {
  if (!splits || splits.length === 0) return null;
  // Sets read as one group per distance: "1200: 4:01, 3:58 · 300: 0:52".
  if (labels && isRepSets(labels)) {
    const parts: string[] = [];
    let rep = 0;
    for (const group of repGroups(labels)) {
      const times = splits.slice(rep, rep + group.count).map((seconds) => formatDuration(seconds) ?? '–');
      rep += group.count;
      if (times.length > 0) parts.push(`${group.label}: ${times.join(', ')}`);
    }
    return parts.join(' · ');
  }
  return splits
    .map((seconds, rep) => {
      const time = formatDuration(seconds) ?? '–';
      return labels?.[rep] ? `${labels[rep]} ${time}` : time;
    })
    .join(' · ');
}

/**
 * A ladder typed by the coach, "400, 800, 1200", as one distance per rep. Commas
 * separate reps so a distance can have a space in it, like "1 mile".
 */
export function parseLadder(text: string): string[] {
  return text
    .split(',')
    .map((rep) => rep.trim())
    .filter(Boolean);
}

/** The intensity buttons on a workout, in order. Anything else is "Other". */
export const INTENSITY_PRESETS = ['Easy', 'Moderate', 'Hard', 'Race Effort'] as const;

/**
 * A saved intensity read back onto the buttons: "hard" lights Hard, and a word
 * of the coach's own, like "Tempo", lights Other with the word kept.
 */
export type IntensityChoice = (typeof INTENSITY_PRESETS)[number] | 'Other';

export function intensityChoice(
  text: string | null | undefined
): { choice: IntensityChoice | null; other: string } {
  const typed = (text ?? '').trim();
  if (!typed) return { choice: null, other: '' };
  const preset = INTENSITY_PRESETS.find((p) => p.toLowerCase() === typed.toLowerCase());
  return preset ? { choice: preset, other: '' } : { choice: 'Other', other: typed };
}

/**
 * A workout's rep distances grouped where one repeats back to back:
 * 1200, 1200, 1200, 1200, 300, 300, 300 → 4 × 1200, then 3 × 300.
 */
export function repGroups(labels: readonly string[]): { label: string; count: number }[] {
  const groups: { label: string; count: number }[] = [];
  for (const label of labels) {
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.count += 1;
    else groups.push({ label, count: 1 });
  }
  return groups;
}

/**
 * Sets, like 4 × 1200 then 3 × 300, rather than a ladder: some distance is run
 * twice in a row. A ladder changes distance every rep. Both are stored the same
 * way, one distance per rep, so this is how a screen tells them apart.
 */
export function isRepSets(labels: readonly string[] | null | undefined): boolean {
  return !!labels && repGroups(labels).some((group) => group.count > 1);
}

/** Sets as the coach types them, one row each, spread into a distance per rep. */
export function expandSets(rows: readonly { reps: number; distance: string }[]): string[] {
  return rows.flatMap((row) => Array.from({ length: row.reps }, () => row.distance));
}

/**
 * The name of one rep's box on the log form: "1200 · 2 of 4" in sets, so a
 * runner knows where they are in the set, and "Rep 3 · 800" in a ladder.
 */
export function repFieldLabel(labels: readonly string[] | null | undefined, rep: number): string {
  const label = labels?.[rep];
  if (!labels || !label) return `Rep ${rep + 1}`;
  if (!isRepSets(labels)) return `Rep ${rep + 1} · ${label}`;
  let start = rep;
  while (start > 0 && labels[start - 1] === label) start -= 1;
  let end = rep;
  while (end + 1 < labels.length && labels[end + 1] === label) end += 1;
  const size = end - start + 1;
  return size === 1 ? label : `${label} · ${rep - start + 1} of ${size}`;
}

export function formatMiles(miles: number | null): string | null {
  if (miles === null) return null;
  return `${milesNumber(miles)} mi`;
}

/** The number on its own: "6", "6.2". Shared so a range reads like a single. */
export function milesNumber(miles: number): string {
  const trimmed = Number(miles);
  return trimmed % 1 === 0 ? trimmed.toFixed(0) : trimmed.toFixed(2).replace(/0$/, '');
}

/**
 * A planned distance, which may be a range: "6 mi", or "4–6 mi".
 *
 * An en dash rather than a hyphen, because this sits next to times like
 * "42:30" where a hyphen reads as a minus. A far end without a near end is not
 * a range, so it is ignored rather than shown as half of one.
 */
export function formatMileRange(
  miles: number | null,
  milesMax: number | null
): string | null {
  if (miles === null) return null;
  if (milesMax === null || Number(milesMax) <= Number(miles)) return formatMiles(miles);
  return `${milesNumber(miles)}\u2013${milesNumber(milesMax)} mi`;
}

export const firstName = (fullName: string | null | undefined): string =>
  fullName?.trim().split(/\s+/)[0] ?? '';

export const roleLabel = (role: string): string =>
  ({
    admin: 'Admin',
    coach: 'Coach',
    athlete: 'Athlete',
    private_client: 'One-on-one',
    parent: 'Parent',
  })[role] ?? role;

/**
 * Reads a race time the way a runner writes it: "18:23", "1:02:33", or a bare
 * number of seconds. Returns null on anything it cannot make sense of, so the
 * caller can leave the field alone rather than storing a wrong time.
 */
export function parseDuration(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const parts = trimmed.split(':');
  if (parts.some((part) => !/^\d{1,2}$/.test(part.trim()))) return null;

  const numbers = parts.map((part) => Number(part));
  if (numbers.length === 1) return numbers[0]! > 0 ? numbers[0]! : null;
  if (numbers.length === 2) {
    const [minutes, seconds] = numbers as [number, number];
    if (seconds > 59) return null;
    const total = minutes * 60 + seconds;
    return total > 0 ? total : null;
  }
  if (numbers.length === 3) {
    const [hours, minutes, seconds] = numbers as [number, number, number];
    if (minutes > 59 || seconds > 59) return null;
    const total = hours * 3600 + minutes * 60 + seconds;
    return total > 0 ? total : null;
  }
  return null;
}
