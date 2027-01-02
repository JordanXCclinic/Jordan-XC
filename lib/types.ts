import type { RaceEvent } from './race';
import type { NotificationPrefs } from './notifications';

export type AppRole = 'admin' | 'coach' | 'athlete' | 'private_client' | 'parent';

export type Audience = 'everyone' | 'clinic' | 'private' | 'coaches';

export type MeetingMode = 'in_person' | 'video' | 'phone';

export type Profile = {
  id: string;
  full_name: string;
  role: AppRole;
  date_of_birth: string | null;
  phone: string | null;
  graduation_year: number | null;
  onboarded_at: string | null;
  push_token: string | null;
  notification_prefs: NotificationPrefs | null;
  /** A runner without a phone, whose account their parent set up and runs. */
  managed: boolean;
  /**
   * A one-on-one client who is also in the summer clinic (0044), so they and
   * their parents see clinic content too. Not in PROFILE_COLUMNS: only the
   * roster reads it, in a query of its own, so a database without the column
   * yet costs the roster a badge rather than every screen its profile.
   */
  in_clinic?: boolean;
};

export const PROFILE_COLUMNS =
  'id, full_name, role, date_of_birth, phone, graduation_year, onboarded_at, push_token, notification_prefs, managed';

/**
 * The intake form. Everything here is optional except the athlete it belongs to.
 *
 * There is deliberately no health information on it — no injuries, conditions,
 * allergies or medication. The coach handles all of that with parents directly,
 * so the app holds none of it.
 */
export type AthleteProfile = {
  athlete_id: string;
  school: string | null;
  grade: string | null;
  goals: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  emergency_contact_relationship: string | null;
  updated_at: string;
};

export const ATHLETE_PROFILE_COLUMNS =
  'athlete_id, school, grade, goals, emergency_contact_name, emergency_contact_phone, emergency_contact_relationship, updated_at';

export type PersonalBest = {
  id: string;
  athlete_id: string;
  event: string;
  /** Seconds, to the hundredth when given (0037). Postgres numeric can come back as a string. */
  result_seconds: number | string;
  recorded_on: string | null;
  meet_name: string | null;
};

export const PERSONAL_BEST_COLUMNS =
  'id, athlete_id, event, result_seconds, recorded_on, meet_name';

export type Practice = {
  id: string;
  starts_at: string;
  ends_at: string | null;
  location_name: string;
  /** Street address or maps link for directions; null searches location_name. */
  map_address: string | null;
  meeting_point: string | null;
  notes: string | null;
  status: 'scheduled' | 'moved' | 'cancelled';
  audience: Audience;
  /** When set, this is for that athlete alone and `audience` is ignored. */
  audience_athlete_id: string | null;
};

export const PRACTICE_COLUMNS =
  'id, starts_at, ends_at, location_name, map_address, meeting_point, notes, status, audience, audience_athlete_id';

export type Announcement = {
  id: string;
  title: string;
  body: string;
  audience: Audience;
  audience_athlete_id: string | null;
  pinned: boolean;
  published_at: string | null;
  created_at: string;
};

export const ANNOUNCEMENT_COLUMNS =
  'id, title, body, audience, audience_athlete_id, pinned, published_at, created_at';

export type Post = {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  body: string;
  category: string | null;
  hero_image_url: string | null;
  video_url: string | null;
  published_at: string | null;
};

export const POST_COLUMNS =
  'id, title, slug, summary, body, category, hero_image_url, video_url, published_at';

export type TrainingPlan = {
  id: string;
  name: string;
  description: string | null;
  audience: Audience;
};

export const TRAINING_PLAN_COLUMNS = 'id, name, description, audience';

export type Workout = {
  id: string;
  plan_id: string;
  week_number: number;
  day_of_week: number;
  title: string;
  description: string | null;
  distance_miles: number | null;
  /** Far end of a planned range. Null when the distance is a single number. */
  distance_miles_max: number | null;
  intensity: string | null;
  /** How many rep times a runner enters when logging it. Null: no splits. */
  split_count: number | null;
  /** What each rep is, like "800m". */
  split_label: string | null;
  /** A ladder: each rep's distance in order, one per rep. Null when all the same. */
  split_labels: string[] | null;
  /** A rest day, written on purpose so the week counts as complete (0033). */
  rest: boolean;
  /** A race day: the meet, with a time logged for each event (0036). */
  race: boolean;
  meet: string | null;
  /** The runner's events at the meet, in order, each with its heat and hip number. */
  race_events: RaceEvent[] | null;
};

export const WORKOUT_COLUMNS =
  'id, plan_id, week_number, day_of_week, title, description, distance_miles, '
  + 'distance_miles_max, intensity, split_count, split_label, split_labels, rest, '
  + 'race, meet, race_events';

export type MeetingSlot = {
  id: string;
  starts_at: string;
  duration_minutes: number;
  mode: MeetingMode;
  location: string | null;
  notes: string | null;
  booked_for: string | null;
  booked_by: string | null;
  booked_at: string | null;
  topic: string | null;
  /** A call the coach arranged directly (by text) and entered already booked (0034). */
  set_by_coach: boolean;
  /** When the coach checked it off; hidden from families from then on (0035). */
  done_at: string | null;
};

export const MEETING_SLOT_COLUMNS =
  'id, starts_at, duration_minutes, mode, location, notes, booked_for, booked_by, booked_at, topic, set_by_coach, done_at';

/** A family asking for a time when none of the open ones work (0043). Only staff and that family see it. */
export type MeetingRequest = {
  id: string;
  athlete_id: string;
  requested_by: string | null;
  message: string;
  created_at: string;
  handled_at: string | null;
  handled_by: string | null;
};

export const MEETING_REQUEST_COLUMNS = 'id, athlete_id, requested_by, message, created_at, handled_at, handled_by';

export type Photo = {
  id: string;
  storage_path: string;
  caption: string | null;
  taken_on: string | null;
  created_at: string;
};

export const PHOTO_COLUMNS = 'id, storage_path, caption, taken_on, created_at';

export type InviteCode = {
  id: string;
  code: string;
  role: AppRole;
  full_name: string;
  season: string;
  /** Shared by an athlete's code and their parent's; it is how the two find each other. */
  family_id: string | null;
  redeemed_at: string | null;
  expires_at: string | null;
};

export const INVITE_CODE_COLUMNS =
  'id, code, role, full_name, season, family_id, redeemed_at, expires_at';

export type WorkoutLog = {
  id: string;
  athlete_id: string;
  workout_id: string | null;
  logged_on: string;
  distance_miles: number | null;
  duration_seconds: number | null;
  effort: number | null;
  notes: string | null;
  /** Differs from athlete_id when a parent entered the run for their athlete. */
  logged_by: string | null;
  /** Each rep's time in seconds, in order, for a workout with splits. */
  split_seconds: number[] | null;
  /**
   * A race's time for each event, in the order of its events, in seconds to
   * the hundredth; null for an event not run. numeric, so it may arrive as strings.
   */
  race_seconds: (number | string | null)[] | null;
  /**
   * Warm-up and cool-down, apart from the workout in distance_miles and
   * duration_seconds (0039). The day's miles are all three together.
   */
  warmup_miles: number | string | null;
  warmup_seconds: number | null;
  cooldown_miles: number | string | null;
  cooldown_seconds: number | null;
};

/** The warm-up and cool-down columns, for queries that read a log's miles. */
export const WARM_COOL_COLUMNS = 'warmup_miles, warmup_seconds, cooldown_miles, cooldown_seconds';

/**
 * A coach's thumbs-up on a logged run (0040). coach_name is copied in when the
 * like is made, because runners cannot read staff profiles.
 */
export type RunLike = {
  log_id: string;
  coach_id: string;
  coach_name: string;
  created_at: string;
};

export const RUN_LIKE_COLUMNS = 'log_id, coach_id, coach_name, created_at';

export const WORKOUT_LOG_COLUMNS =
  'id, athlete_id, workout_id, logged_on, distance_miles, duration_seconds, effort, notes, '
  + `logged_by, split_seconds, race_seconds, ${WARM_COOL_COLUMNS}`;

export const isCoach = (role: AppRole | undefined): boolean =>
  role === 'admin' || role === 'coach';

/** Roles that have training of their own, as opposed to watching someone else's. */
export const isAthlete = (role: AppRole | undefined): boolean =>
  role === 'athlete' || role === 'private_client';

export const isParent = (role: AppRole | undefined): boolean => role === 'parent';

export const MEETING_MODE_LABELS: Record<MeetingMode, string> = {
  in_person: 'In person',
  video: 'Video call',
  phone: 'Phone call',
};

export const AUDIENCE_LABELS: Record<Audience, string> = {
  everyone: 'Everyone',
  clinic: 'Clinic athletes',
  private: 'One-on-one clients',
  coaches: 'Coaches only',
};

/** Events a clinic runner actually races, in the order a coach would list them. */
export const PB_EVENTS = ['800m', '1600m', 'Mile', '3200m', '2 Mile', '5K'] as const;

export const GRADES = ['5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'] as const;
