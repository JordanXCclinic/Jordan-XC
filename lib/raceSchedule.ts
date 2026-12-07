import { supabase } from './supabase';
import { runnerRaces, upcomingRaces, type RaceDay, type RaceEvent, type RunnerRace } from './race';

/**
 * The races still to come on every plan, for the coach's Upcoming races list
 * and the card that opens it. Three small reads: the race days, who is on
 * those plans and from when, and their names.
 */
export async function fetchUpcomingRaces(today: Date = new Date()): Promise<{ days: RaceDay[]; error: string | null }> {
  const { data: workoutRows, error } = await supabase
    .from('workouts')
    .select('plan_id, week_number, day_of_week, title, meet, race_events')
    .eq('race', true);
  if (error) return { days: [], error: error.message };

  const workouts =
    (workoutRows as
      | {
          plan_id: string;
          week_number: number;
          day_of_week: number;
          title: string;
          meet: string | null;
          race_events: RaceEvent[] | null;
        }[]
      | null) ?? [];
  const planIds = [...new Set(workouts.map((workout) => workout.plan_id))];
  if (planIds.length === 0) return { days: [], error: null };

  const { data: assignRows, error: assignError } = await supabase
    .from('plan_assignments')
    .select('plan_id, athlete_id, starts_on')
    .in('plan_id', planIds);
  if (assignError) return { days: [], error: assignError.message };
  const assignments =
    (assignRows as { plan_id: string; athlete_id: string; starts_on: string | null }[] | null) ?? [];

  const athleteIds = [...new Set(assignments.map((assignment) => assignment.athlete_id))];
  const names: Record<string, string> = {};
  if (athleteIds.length > 0) {
    const { data: people } = await supabase.from('profiles').select('id, full_name').in('id', athleteIds);
    for (const person of (people as { id: string; full_name: string }[] | null) ?? []) {
      names[person.id] = person.full_name;
    }
  }

  return { days: upcomingRaces(workouts, assignments, names, today), error: null };
}

/** A runner's race with the times they logged for it, if any. */
export type ScheduledRace = RunnerRace & { seconds: (number | string | null)[] | null };

/**
 * The races on these runners' plans, for their Schedule: a runner's own, or
 * every runner a parent looks after. Meets are races, so they sit on the
 * schedule beside practices. Each carries the newest times logged for it.
 */
export async function fetchRunnerRaces(athleteIds: string[]): Promise<ScheduledRace[]> {
  if (athleteIds.length === 0) return [];

  const { data: assignRows } = await supabase
    .from('plan_assignments')
    .select('plan_id, athlete_id, starts_on')
    .in('athlete_id', athleteIds);
  const assignments =
    (assignRows as { plan_id: string; athlete_id: string; starts_on: string | null }[] | null) ?? [];
  const planIds = [...new Set(assignments.map((assignment) => assignment.plan_id))];
  if (planIds.length === 0) return [];

  const { data: workoutRows } = await supabase
    .from('workouts')
    .select('id, plan_id, week_number, day_of_week, title, meet, race_events')
    .eq('race', true)
    .in('plan_id', planIds);
  const races = runnerRaces(
    (workoutRows as
      | {
          id: string;
          plan_id: string;
          week_number: number;
          day_of_week: number;
          title: string;
          meet: string | null;
          race_events: RaceEvent[] | null;
        }[]
      | null) ?? [],
    assignments
  );
  if (races.length === 0) return [];

  // Newest first, so a corrected time wins over the one it replaced.
  const { data: logRows } = await supabase
    .from('workout_logs')
    .select('workout_id, athlete_id, race_seconds')
    .in('athlete_id', athleteIds)
    .in('workout_id', [...new Set(races.map((race) => race.workoutId))])
    .not('race_seconds', 'is', null)
    .order('created_at', { ascending: false });
  const times = new Map<string, (number | string | null)[]>();
  for (const log of (logRows as
    | { workout_id: string; athlete_id: string; race_seconds: (number | string | null)[] }[]
    | null) ?? []) {
    const key = `${log.athlete_id}:${log.workout_id}`;
    if (!times.has(key)) times.set(key, log.race_seconds);
  }

  return races.map((race) => ({ ...race, seconds: times.get(`${race.athleteId}:${race.workoutId}`) ?? null }));
}
