/**
 * Races on a training plan (0036): the events a runner is entered in, and the
 * times they log for them. Kept apart from the screens so the parsing can be
 * tested on its own.
 */

export type RaceEvent = {
  /** What is run: "1600m", "Mile", "4x400 relay". */
  event: string;
  heat: string | null;
  /** The hip number the runner wears. */
  hip: string | null;
};

/**
 * A race time as a runner types it, in seconds to the hundredth:
 * "58.3" → 58.3, "4:58.32" → 298.32, "10:45" → 645, "1:02:03.4" → 3723.4.
 * Null for anything that is not a time.
 */
export function parseRaceTime(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,2}(:\d{1,2}){0,2}(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, fraction = ''] = trimmed.split('.');
  const parts = whole!.split(':').map(Number);
  // Minutes and seconds after the first part stay under 60.
  if (parts.slice(1).some((part) => part >= 60)) return null;
  const seconds = parts.reduce((total, part) => total * 60 + part, 0) + Number(`0.${fraction || '0'}`);
  return seconds > 0 ? Math.round(seconds * 100) / 100 : null;
}

const pad = (value: number) => String(value).padStart(2, '0');

/**
 * A race time the way a results sheet shows it: "58.30" under a minute,
 * "4:58.32", or "10:45" when there are no hundredths.
 */
export function formatRaceTime(value: number | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  const hundredths = Math.round(seconds * 100);
  const whole = Math.floor(hundredths / 100);
  const fraction = hundredths % 100;
  if (whole < 60) return `${whole}.${pad(fraction)}`;
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  const clock = hours > 0 ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`;
  return fraction > 0 ? `${clock}.${pad(fraction)}` : clock;
}

/** "Heat 2 · Hip 7", or whichever of the two is set. */
export function heatAndHip(event: RaceEvent): string {
  return [event.heat ? `Heat ${event.heat}` : null, event.hip ? `Hip ${event.hip}` : null]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Each event beside the time logged for it, skipping events not run:
 * [{ event: "1600m", time: "4:58.32" }]. A time with no event left (the coach
 * took one off after it was logged) is still shown, as "Event 3".
 */
export function raceResults(
  events: RaceEvent[] | null | undefined,
  seconds: (number | string | null)[] | null | undefined
): { event: string; time: string }[] {
  if (!seconds) return [];
  return seconds.flatMap((value, index) => {
    const time = formatRaceTime(value);
    return time ? [{ event: events?.[index]?.event ?? `Event ${index + 1}`, time }] : [];
  });
}
