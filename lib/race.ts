/**
 * Races on a training plan (0036): the events a runner is entered in, and the
 * times they log for them. Kept apart from the screens so the parsing can be
 * tested on its own.
 */

import { localDateKey } from './format';
import { workoutDate } from './training';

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

/** One runner's entry at a meet: their events, and the plan the race is on. */
export type RaceEntry = {
  athleteId: string;
  name: string;
  planId: string;
  /** The plan week the race is in, to open the plan on it. */
  week: number;
  events: RaceEvent[];
};

export type MeetOnDay = { meet: string; runners: RaceEntry[] };

export type RaceDay = {
  /** "2026-12-05". */
  key: string;
  date: Date;
  meets: MeetOnDay[];
};

/**
 * Every race still to come across the plans, for the coach: by date, then by
 * meet, then by runner. A race is a plan day, so its date is the runner's own:
 * the plan's week and day counted from when that runner's assignment starts.
 * Today's races stay on until the day is over.
 */
export function upcomingRaces(
  workouts: {
    plan_id: string;
    week_number: number;
    day_of_week: number;
    title: string;
    meet: string | null;
    race_events: RaceEvent[] | null;
  }[],
  assignments: { plan_id: string; athlete_id: string; starts_on: string | null }[],
  names: Record<string, string>,
  today: Date = new Date()
): RaceDay[] {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const days = new Map<string, { date: Date; meets: Map<string, MeetOnDay> }>();

  for (const workout of workouts) {
    const meetName = (workout.meet ?? workout.title).trim();
    for (const assignment of assignments) {
      if (assignment.plan_id !== workout.plan_id || !assignment.starts_on) continue;
      const date = workoutDate(assignment.starts_on, workout.week_number, workout.day_of_week);
      if (!date || date < start) continue;

      const key = localDateKey(date);
      let day = days.get(key);
      if (!day) {
        day = { date, meets: new Map() };
        days.set(key, day);
      }
      // The same meet typed twice on two plans is still one meet.
      const meetKey = meetName.toLowerCase();
      let meet = day.meets.get(meetKey);
      if (!meet) {
        meet = { meet: meetName, runners: [] };
        day.meets.set(meetKey, meet);
      }
      meet.runners.push({
        athleteId: assignment.athlete_id,
        name: names[assignment.athlete_id] ?? 'An athlete',
        planId: workout.plan_id,
        week: workout.week_number,
        events: workout.race_events ?? [],
      });
    }
  }

  const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' });
  return [...days.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, day]) => ({
      key,
      date: day.date,
      meets: [...day.meets.values()]
        .sort((a, b) => byName(a.meet, b.meet))
        .map((meet) => ({ ...meet, runners: meet.runners.sort((a, b) => byName(a.name, b.name)) })),
    }));
}

/** A race on one runner's plan, on that runner's own date. */
export type RunnerRace = {
  workoutId: string;
  athleteId: string;
  /** "2026-12-12". */
  key: string;
  date: Date;
  meet: string;
  events: RaceEvent[];
};

/**
 * Every race on the plans these runners are on, past and to come, soonest
 * first: what a runner's Schedule shows beside practices. Each runner's date
 * counts from when their own assignment starts, as on their Training tab.
 */
export function runnerRaces(
  workouts: {
    id: string;
    plan_id: string;
    week_number: number;
    day_of_week: number;
    title: string;
    meet: string | null;
    race_events: RaceEvent[] | null;
  }[],
  assignments: { plan_id: string; athlete_id: string; starts_on: string | null }[]
): RunnerRace[] {
  const races: RunnerRace[] = [];
  for (const workout of workouts) {
    for (const assignment of assignments) {
      if (assignment.plan_id !== workout.plan_id || !assignment.starts_on) continue;
      const date = workoutDate(assignment.starts_on, workout.week_number, workout.day_of_week);
      if (!date) continue;
      races.push({
        workoutId: workout.id,
        athleteId: assignment.athlete_id,
        key: localDateKey(date),
        date,
        meet: (workout.meet ?? workout.title).trim(),
        events: workout.race_events ?? [],
      });
    }
  }
  return races.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.meet.localeCompare(b.meet)));
}
