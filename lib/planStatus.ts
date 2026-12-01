import { mondayOf, planWeekOf } from './training';

/**
 * Whether a plan's week is written, for the coach's list of plans.
 *
 * A week is ready once all seven days have something on them: a workout or a
 * rest day (0033). Nothing on any day is not written; anything in between is
 * partly written.
 */
export type NextWeekStatus =
  /** The plan has no start date, so it has no calendar weeks yet. */
  | { kind: 'no-start' }
  /** The week checked comes before the plan starts. */
  | { kind: 'later' }
  | {
      kind: 'week';
      /** The plan's week number for the week checked. */
      week: number;
      /** That week's Monday. */
      monday: Date;
      /** Days of that week with a workout or rest day on them, 0 to 7. */
      filled: number;
      state: 'ready' | 'partial' | 'empty';
    };

/**
 * Which week the plans list checks today, and which marks it shows.
 *
 * The weekend is when the coach writes the coming week, so Saturday and Sunday
 * show every plan's mark for next week: done, not written, or partly written.
 * Monday to Friday that week is under way, and the list shows only the green
 * check on plans whose week is fully written, never a cross.
 */
export function planCheck(today: Date = new Date()): { week: 'next' | 'this'; marks: 'all' | 'done' } {
  const weekend = today.getDay() === 6 || today.getDay() === 0;
  return weekend ? { week: 'next', marks: 'all' } : { week: 'this', marks: 'done' };
}

/** How much of the week starting on this Monday a plan has written. */
export function weekStatus(
  startsOn: string | null,
  workouts: { week_number: number; day_of_week: number }[],
  monday: Date
): NextWeekStatus {
  if (!startsOn) return { kind: 'no-start' };
  const week = planWeekOf(startsOn, monday);
  if (week === null) return { kind: 'later' };

  const days = new Set(
    workouts.filter((w) => w.week_number === week && w.day_of_week >= 1 && w.day_of_week <= 7).map((w) => w.day_of_week)
  );
  const filled = days.size;
  return {
    kind: 'week',
    week,
    monday,
    filled,
    state: filled >= 7 ? 'ready' : filled === 0 ? 'empty' : 'partial',
  };
}

/** The week after this one. */
export function nextWeekStatus(
  startsOn: string | null,
  workouts: { week_number: number; day_of_week: number }[],
  today: Date = new Date()
): NextWeekStatus {
  const monday = mondayOf(today);
  monday.setDate(monday.getDate() + 7);
  return weekStatus(startsOn, workouts, monday);
}

/** The week under way: Monday to Sunday, today in it. */
export function thisWeekStatus(
  startsOn: string | null,
  workouts: { week_number: number; day_of_week: number }[],
  today: Date = new Date()
): NextWeekStatus {
  return weekStatus(startsOn, workouts, mondayOf(today));
}

/**
 * Runs logged by the athletes on each plan, for the plans list: a plan's
 * count is every run its runners logged in the week, their own runs included.
 * A runner on two plans counts toward both.
 */
export function runsPerPlan(
  plans: { id: string; athleteIds: string[] }[],
  runs: { athlete_id: string }[]
): Record<string, number> {
  const byAthlete = new Map<string, number>();
  for (const run of runs) byAthlete.set(run.athlete_id, (byAthlete.get(run.athlete_id) ?? 0) + 1);
  const out: Record<string, number> = {};
  for (const plan of plans) {
    out[plan.id] = [...new Set(plan.athleteIds)].reduce((sum, id) => sum + (byAthlete.get(id) ?? 0), 0);
  }
  return out;
}
