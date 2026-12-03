import { supabase } from './supabase';
import { upcomingRaces, type RaceDay, type RaceEvent } from './race';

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
