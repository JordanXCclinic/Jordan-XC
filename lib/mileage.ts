import { formatDuration, formatMiles, formatPace, localDateKey } from './format';

/** A logged run's miles and times, with its warm-up and cool-down when given (0039). */
export type RunParts = {
  distance_miles: number | string | null;
  duration_seconds?: number | null;
  warmup_miles?: number | string | null;
  warmup_seconds?: number | null;
  cooldown_miles?: number | string | null;
  cooldown_seconds?: number | null;
};

/** numeric columns can arrive as strings from PostgREST; anything not a real distance is 0. */
function milesIn(value: number | string | null | undefined): number {
  const miles = Number(value);
  return value !== null && value !== undefined && Number.isFinite(miles) && miles > 0 ? miles : 0;
}

/** The day's miles for one log: the run or workout, plus its warm-up and cool-down. */
export function runMiles(run: RunParts): number {
  return milesIn(run.distance_miles) + milesIn(run.warmup_miles) + milesIn(run.cooldown_miles);
}

/**
 * The time and miles of a log that can be paced: each part that has both a
 * distance and a time. For a week's average pace.
 */
export function pacedParts(run: RunParts): { seconds: number; miles: number } {
  let seconds = 0;
  let miles = 0;
  for (const [distance, time] of [
    [run.distance_miles, run.duration_seconds],
    [run.warmup_miles, run.warmup_seconds],
    [run.cooldown_miles, run.cooldown_seconds],
  ] as const) {
    if (time && time > 0 && milesIn(distance) > 0) {
      seconds += time;
      miles += milesIn(distance);
    }
  }
  return { seconds, miles };
}

/**
 * The warm-up and cool-down as lines to show under a run: "Warm-up 2 mi ·
 * 17:00 · 8:30 /mi". Empty for a run logged without them.
 */
export function warmCoolLines(run: RunParts): string[] {
  const lines: string[] = [];
  for (const [label, distance, time] of [
    ['Warm-up', run.warmup_miles, run.warmup_seconds],
    ['Cool-down', run.cooldown_miles, run.cooldown_seconds],
  ] as const) {
    const miles = milesIn(distance);
    const parts = [
      miles > 0 ? formatMiles(round2(miles)) : null,
      formatDuration(time ?? null),
      miles > 0 ? formatPace(miles, time) : null,
    ].filter(Boolean);
    if (parts.length > 0) lines.push(`${label} ${parts.join(' \u00b7 ')}`);
  }
  return lines;
}


/**
 * Adding up an athlete's own week of running, for the weekly mileage card.
 * Kept apart from the component so the arithmetic can be tested on its own.
 */

/** The seven days of the week starting on this Monday, Monday first. */
export function weekDays(monday: Date): Date[] {
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(monday);
    // setDate rather than adding milliseconds, so a clock change cannot move it.
    day.setDate(monday.getDate() + index);
    return day;
  });
}

/**
 * Miles run on each day of the week, Monday first. Two runs on one day add up,
 * and a log with no distance (time only) counts as nothing rather than failing.
 */
export function milesByDay(logs: ({ logged_on: string } & RunParts)[], monday: Date): number[] {
  const index = new Map(weekDays(monday).map((day, i) => [localDateKey(day), i]));
  const totals = [0, 0, 0, 0, 0, 0, 0];
  for (const log of logs) {
    const i = index.get(log.logged_on);
    if (i === undefined) continue;
    // Warm-up and cool-down count toward the day as much as the workout does.
    totals[i]! += runMiles(log);
  }
  return totals.map(round2);
}

/**
 * The miles a plan sets for one week, as a range when any workout has one.
 * Null when the week has no distances in it at all, so the card shows a total
 * on its own rather than a target of zero.
 */
export function plannedMiles(
  workouts: { distance_miles: number | string | null; distance_miles_max: number | string | null }[]
): { min: number; max: number } | null {
  let min = 0;
  let max = 0;
  let any = false;
  for (const workout of workouts) {
    if (workout.distance_miles === null) continue;
    const near = Number(workout.distance_miles);
    if (!Number.isFinite(near)) continue;
    const far = workout.distance_miles_max === null ? near : Number(workout.distance_miles_max);
    min += near;
    max += Number.isFinite(far) && far > near ? far : near;
    any = true;
  }
  return any ? { min: round2(min), max: round2(max) } : null;
}

export const round2 = (value: number): number => Math.round(value * 100) / 100;
