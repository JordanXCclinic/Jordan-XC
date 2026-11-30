import { localDateKey } from './format';
import { round2 } from './mileage';

/**
 * The coach's activity feed: every run the clinic logged on one day, like a
 * club's feed in a running app. Kept apart from the screen so the sums can be
 * tested on their own.
 */

type Run = { athlete_id: string; distance_miles: number | string | null };

/** How many runs, by how many runners, and the miles between them. */
export function summarizeDay(runs: Run[]): { runs: number; runners: number; miles: number } {
  let miles = 0;
  for (const run of runs) {
    // numeric columns can arrive as strings from PostgREST.
    const distance = Number(run.distance_miles);
    if (run.distance_miles !== null && Number.isFinite(distance) && distance > 0) miles += distance;
  }
  return {
    runs: runs.length,
    runners: new Set(runs.map((run) => run.athlete_id)).size,
    miles: round2(miles),
  };
}

/** The day before or after a "2026-11-29" key, by the calendar rather than by 24 hours. */
export function shiftDay(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number);
  return localDateKey(new Date(y!, m! - 1, d! + days));
}
