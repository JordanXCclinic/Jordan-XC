import { localDateKey, parseLocalDateTime } from './format';
import { round2, runMiles, type RunParts } from './mileage';
import { planDayToday, planWeekOf } from './training';

/**
 * The coach's activity feed: every run the clinic logged on one day, like a
 * club's feed in a running app. Kept apart from the screen so the sums can be
 * tested on their own.
 */

type Run = { athlete_id: string } & RunParts;

/** How many runs, by how many runners, and the miles between them. */
export function summarizeDay(runs: Run[]): { runs: number; runners: number; miles: number } {
  let miles = 0;
  // Warm-up and cool-down are miles run that day too (0039).
  for (const run of runs) miles += runMiles(run);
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

/** A runner's plan assignment, as plan_assignments holds it. */
export type Assignment = { athlete_id: string; plan_id: string; starts_on: string };

/**
 * Which plan day a run fell on, for a run logged without tapping a workout
 * (from Log a run on the Me tab): the plan the runner was on that day, which
 * is the one that started most recently on or before it, then its week and
 * weekday. Null when no plan had started by then.
 */
export function planDayFor(
  assignments: readonly Assignment[],
  athleteId: string,
  loggedOn: string
): { planId: string; week: number; day: number } | null {
  const date = parseLocalDateTime(loggedOn, '00:00');
  if (!date) return null;
  const current = assignments
    .filter((a) => a.athlete_id === athleteId && a.starts_on <= loggedOn)
    .sort((a, b) => (a.starts_on < b.starts_on ? 1 : -1))[0];
  if (!current) return null;
  const week = planWeekOf(current.starts_on, date);
  return week ? { planId: current.plan_id, week, day: planDayToday(date) } : null;
}

/** Efforts this high on a day planned easy are worth a coach's look. */
export const HEADS_UP_EFFORT = 9;

/**
 * A flag for the coach when a run was much harder than planned: an effort of
 * 9 or 10 out of 10 on a day the plan called easy (or recovery). Null when
 * nothing stands out, including when the plan gave no intensity.
 */
export function headsUp(effort: number | null | undefined, plannedIntensity: string | null | undefined): string | null {
  if (effort == null || effort < HEADS_UP_EFFORT) return null;
  const planned = (plannedIntensity ?? '').toLowerCase();
  if (!/\b(easy|recovery)\b/.test(planned)) return null;
  return `Effort ${effort}/10 on a day planned ${plannedIntensity!.trim().toLowerCase()}`;
}
