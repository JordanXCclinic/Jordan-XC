import { useCallback, useEffect, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Badge } from '../../components/Badge';
import { Card } from '../../components/Card';
import { EmptyState, LoadingState, Screen } from '../../components/Screen';
import { SegmentedControl } from '../../components/SegmentedControl';
import type { WorkoutLogEntry } from '../../components/WorkoutLogForm';
import { WorkoutLogSheet } from '../../components/WorkoutLogSheet';
import { useAthlete } from '../../lib/athlete';
import { useAuth } from '../../lib/auth';
import { firstName,
  formatDate,
  formatMileRange,
  formatShortDate,
  isSameDay,
  parseLocalDateTime,
  planDayLabel,
  splitsLabel,
} from '../../lib/format';
import { likedLine } from '../../lib/likes';
import { fetchLikes } from '../../lib/runLikes';
import { heatAndHip, raceResults } from '../../lib/race';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { currentWeekNumber, planPositionToday, workoutDate } from '../../lib/training';
import { WARM_COOL_COLUMNS,
  TRAINING_PLAN_COLUMNS,
  WORKOUT_COLUMNS,
  isAthlete,
  isParent,
  type RunLike,
  type TrainingPlan,
  type Workout,
} from '../../lib/types';
import { radius, spacing, type, type Palette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/appearance';

/** A logged run as this screen reads it back: enough to show and change a race. */
type RaceLog = {
  id: string;
  workout_id: string | null;
  logged_on: string;
  distance_miles: number | string | null;
  duration_seconds: number | null;
  effort: number | null;
  notes: string | null;
  split_seconds: number[] | null;
  race_seconds: (number | string | null)[] | null;
  warmup_miles: number | string | null;
  warmup_seconds: number | null;
  cooldown_miles: number | string | null;
  cooldown_seconds: number | null;
};

/** A race's logged results, in the shape the log form changes. */
function entryFor(log: RaceLog, workout: Workout): WorkoutLogEntry {
  return {
    ...log,
    workout_title: workout.meet ?? workout.title,
    workout_split_count: null,
    workout_split_label: null,
    workout_split_labels: null,
    workout_race_events: workout.race_events,
  };
}

export default function Training() {

  const c = useTheme();

  const styles = useThemedStyles(makeStyles);

  const { profile, role } = useAuth();
  const { athletes, activeAthleteId, setActiveAthleteId, activeAthlete } = useAthlete();

  const [plan, setPlan] = useState<TrainingPlan | null>(null);
  const [paceGroup, setPaceGroup] = useState<number | null>(null);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [loggedIds, setLoggedIds] = useState<Set<string>>(new Set());
  /** "Coach Will liked this", per workout, from the likes on its logged runs. */
  const [likedLines, setLikedLines] = useState<Map<string, string>>(new Map());
  /** Each race's newest logged results, to show on its card and to change. */
  const [raceLogs, setRaceLogs] = useState<Map<string, RaceLog>>(new Map());
  const [week, setWeek] = useState(1);
  /** The assignment's start date; every workout's calendar date comes from it. */
  const [startsOn, setStartsOn] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [logging, setLogging] = useState<Workout | null>(null);
  /** Set when the sheet is changing results already logged, not adding new ones. */
  const [editing, setEditing] = useState<WorkoutLogEntry | null>(null);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured || !activeAthleteId) {
      setLoading(false);
      return;
    }
    setLoading(true);

    const { data: assignment } = await supabase
      .from('plan_assignments')
      .select('plan_id, starts_on, pace_group')
      .eq('athlete_id', activeAthleteId)
      .order('starts_on', { ascending: false })
      .limit(1)
      .maybeSingle();

    const assigned = assignment as
      | { plan_id: string; starts_on: string; pace_group: number | null }
      | null;
    setPaceGroup(assigned?.pace_group ?? null);
    if (!assigned) {
      setPlan(null);
      setWorkouts([]);
      setLoading(false);
      return;
    }

    const [{ data: planRow }, { data: workoutRows }, { data: logRows }] = await Promise.all([
      supabase
        .from('training_plans')
        .select(TRAINING_PLAN_COLUMNS)
        .eq('id', assigned.plan_id)
        .maybeSingle(),
      supabase
        .from('workouts')
        .select(WORKOUT_COLUMNS)
        .eq('plan_id', assigned.plan_id)
        .order('week_number')
        .order('day_of_week'),
      // Newest first, so a race shows and changes its latest results.
      supabase
        .from('workout_logs')
        .select(
          'id, workout_id, logged_on, distance_miles, duration_seconds, effort, notes, split_seconds, race_seconds, '
            + WARM_COOL_COLUMNS
        )
        .eq('athlete_id', activeAthleteId)
        .order('created_at', { ascending: false }),
    ]);

    setPlan((planRow as TrainingPlan | null) ?? null);
    setWorkouts((workoutRows as Workout[] | null) ?? []);
    const logs = (logRows as RaceLog[] | null) ?? [];
    setLoggedIds(new Set(logs.map((row) => row.workout_id).filter((id): id is string => Boolean(id))));
    // A coach's like on any run logged for a workout shows on that workout,
    // each coach named once however many of its runs they liked.
    const likes = await fetchLikes(logs.map((row) => row.id));
    const byWorkout = new Map<string, RunLike[]>();
    for (const row of logs) {
      const found = likes[row.id];
      if (!row.workout_id || !found) continue;
      const seen = byWorkout.get(row.workout_id) ?? [];
      for (const like of found) {
        if (!seen.some((other) => other.coach_id === like.coach_id)) seen.push(like);
      }
      byWorkout.set(row.workout_id, seen);
    }
    const lines = new Map<string, string>();
    for (const [workoutId, list] of byWorkout) {
      const line = likedLine(list);
      if (line) lines.set(workoutId, line);
    }
    setLikedLines(lines);
    // A race's newest results, to show on its card and to open for changing.
    const latest = new Map<string, RaceLog>();
    for (const row of logs) {
      if (row.workout_id && row.race_seconds && !latest.has(row.workout_id)) latest.set(row.workout_id, row);
    }
    setRaceLogs(latest);
    setStartsOn(assigned.starts_on);
    setWeek(currentWeekNumber(assigned.starts_on));
    setLoading(false);
  }, [activeAthleteId]);

  useEffect(() => {
    void load();
  }, [load]);

  const weeks = useMemo(
    () => [...new Set(workouts.map((workout) => workout.week_number))].sort((a, b) => a - b),
    [workouts]
  );

  const shown = useMemo(
    () => workouts.filter((workout) => workout.week_number === week),
    [workouts, week]
  );

  // An athlete logs their own training, and a parent logs for the athlete they
  // guard — plenty of these runners have no phone of their own, so without that
  // second case they would have no training history at all.
  const canLog = Boolean(
    activeAthleteId && (activeAthleteId === profile?.id || isParent(role))
  );
  const now = new Date();
  const start = startsOn ? parseLocalDateTime(startsOn, '00:00') : null;
  const notStarted = Boolean(startsOn && !planPositionToday(startsOn, now));
  const weekStart = startsOn ? workoutDate(startsOn, week, 1) : null;
  const weekEnd = startsOn ? workoutDate(startsOn, week, 7) : null;

  const subtitle = activeAthlete && !isAthlete(role)
    ? `${firstName(activeAthlete.full_name)}’s plan`
    : role === 'private_client'
      ? 'Your one-on-one plan'
      : 'Your clinic plan';

  return (
    <Screen title="Training" subtitle={subtitle} onRefresh={load}>
      {athletes.length > 1 ? (
        <SegmentedControl
          options={athletes.map((athlete) => ({
            value: athlete.id,
            label: firstName(athlete.full_name),
          }))}
          value={activeAthleteId ?? athletes[0]!.id}
          onChange={setActiveAthleteId}
        />
      ) : null}

      {loading ? (
        <LoadingState label="Loading your plan" />
      ) : !plan ? (
        <EmptyState
          icon="fitness-outline"
          message="No plan assigned yet. Your coach will put one together before the season starts."
        />
      ) : (
        <>
          <Card accent="primary">
            <Text style={styles.planName}>{plan.name}</Text>
            {plan.description ? <Text style={styles.planDesc}>{plan.description}</Text> : null}
            {/* The paces themselves are in the coach's notebook at practice. */}
            {paceGroup ? (
              <View style={styles.paceRow}>
                <Badge label={`Pace group ${paceGroup}`} tone="primary" />
              </View>
            ) : null}
            {notStarted && start ? (
              <View style={styles.startsRow}>
                <Ionicons name="flag-outline" size={14} color={c.primary} />
                <Text style={styles.startsText}>Starts {formatDate(start)}</Text>
              </View>
            ) : null}
          </Card>

          {weeks.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.weeks}
            >
              {weeks.map((number) => {
                const selected = number === week;
                return (
                  <Pressable
                    key={number}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    onPress={() => setWeek(number)}
                    style={[styles.weekChip, selected && styles.weekChipSelected]}
                  >
                    <Text style={[styles.weekText, selected && styles.weekTextSelected]}>
                      Week {number}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          {weekStart && weekEnd ? (
            <Text style={styles.weekRange}>
              Week {week} · {formatShortDate(weekStart)} – {formatShortDate(weekEnd)}
            </Text>
          ) : null}

          {shown.length === 0 ? (
            <EmptyState icon="bed-outline" message="Nothing written for this week yet." />
          ) : (
            shown.map((workout) => {
              // "Today" is a date, not a weekday: a plan starting next June has
              // a Monday in week one, but that is not this Monday.
              const date = startsOn
                ? workoutDate(startsOn, workout.week_number, workout.day_of_week)
                : null;
              const isToday = date ? isSameDay(date, now) : false;
              const isPast = date ? !isToday && date < now : false;
              const logged = loggedIds.has(workout.id);
              const raceLog = workout.race ? raceLogs.get(workout.id) : undefined;
              const results = raceLog ? raceResults(workout.race_events, raceLog.race_seconds) : [];
              return (
                <Card
                  key={workout.id}
                  accent={workout.race ? 'danger' : isToday ? 'primary' : undefined}
                  style={workout.race ? styles.raceCard : undefined}
                >
                  <View style={styles.head}>
                    <View style={styles.headLeft}>
                      <Text style={[styles.day, isToday && styles.dayToday]}>
                        {planDayLabel(workout.day_of_week)}
                      </Text>
                      {logged ? <Badge label="Logged" tone="success" /> : null}
                    </View>
                    {date ? (
                      <View
                        style={[
                          styles.dateBubble,
                          isPast && styles.dateBubblePast,
                          isToday && styles.dateBubbleToday,
                        ]}
                      >
                        <Text
                          style={[
                            styles.dateBubbleText,
                            isPast && styles.dateBubbleTextPast,
                            isToday && styles.dateBubbleTextToday,
                          ]}
                        >
                          {isToday ? `Today · ${formatShortDate(date)}` : formatShortDate(date)}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {workout.race ? (
                    <View style={styles.raceKicker}>
                      <Ionicons name="flag" size={15} color={c.danger} />
                      <Text style={styles.raceKickerText}>Race day</Text>
                    </View>
                  ) : null}
                  <Text style={styles.title}>{workout.race ? (workout.meet ?? workout.title) : workout.title}</Text>

                  {workout.race && workout.race_events ? (
                    <View style={styles.raceEvents}>
                      {workout.race_events.map((event, index) => (
                        <View key={index} style={styles.raceEvent}>
                          <Text style={styles.raceEventName}>{event.event}</Text>
                          {heatAndHip(event) ? (
                            <Text style={styles.raceEventMeta}>{heatAndHip(event)}</Text>
                          ) : null}
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {results.length > 0 ? (
                    <View style={styles.results}>
                      <Text style={styles.resultsHead}>Results</Text>
                      {results.map((result, index) => (
                        <Text key={index} style={styles.result}>
                          {result.event} <Text style={styles.resultTime}>{result.time}</Text>
                        </Text>
                      ))}
                    </View>
                  ) : null}

                  <View style={styles.metaRow}>
                    {formatMileRange(workout.distance_miles, workout.distance_miles_max) ? (
                      <Badge
                        label={formatMileRange(workout.distance_miles, workout.distance_miles_max)!}
                        tone="primary"
                      />
                    ) : null}
                    {workout.intensity ? <Badge label={workout.intensity} /> : null}
                    {workout.split_count ? <Badge label={splitsLabel(workout)} /> : null}
                  </View>

                  {workout.description ? (
                    <Text style={styles.body}>{workout.description}</Text>
                  ) : null}

                  {likedLines.get(workout.id) ? (
                    <View style={styles.liked}>
                      <Ionicons name="thumbs-up" size={15} color={c.success} />
                      <Text style={styles.likedText}>{likedLines.get(workout.id)}</Text>
                    </View>
                  ) : null}

                  {/* A rest day has nothing to log. */}
                  {canLog && !workout.rest ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        // A race already logged opens those results to change
                        // them, rather than saving a second set beside them.
                        setEditing(raceLog ? entryFor(raceLog, workout) : null);
                        setLogging(workout);
                      }}
                      style={({ pressed }) => [styles.logButton, pressed && styles.pressed]}
                    >
                      <Ionicons
                        name={
                          raceLog
                            ? 'create-outline'
                            : logged
                              ? 'add-circle-outline'
                              : workout.race
                                ? 'stopwatch-outline'
                                : 'checkmark-circle-outline'
                        }
                        size={17}
                        color={workout.race ? c.danger : c.primary}
                      />
                      <Text style={[styles.logText, workout.race && styles.logTextRace]}>
                        {raceLog
                          ? isParent(role)
                            ? `Change ${firstName(activeAthlete?.full_name)}’s times`
                            : 'Change your times'
                          : logged
                            ? 'Log again'
                            : workout.race
                              ? isParent(role)
                                ? `Log ${firstName(activeAthlete?.full_name)}’s times`
                                : 'Log your times'
                              : isParent(role)
                                ? `Log this for ${firstName(activeAthlete?.full_name)}`
                                : 'Mark it done'}
                      </Text>
                    </Pressable>
                  ) : null}
                </Card>
              );
            })
          )}
        </>
      )}

      {activeAthleteId ? (
        <WorkoutLogSheet
          workout={logging}
          entry={editing}
          athleteId={activeAthleteId}
          onClose={() => {
            setLogging(null);
            setEditing(null);
          }}
          onSaved={() => {
            setLogging(null);
            setEditing(null);
            void load();
          }}
        />
      ) : null}
    </Screen>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
  planName: { ...type.heading, color: c.text },
  planDesc: { ...type.body, color: c.textMuted, marginTop: spacing.xs },
  paceRow: { flexDirection: 'row', marginTop: spacing.md },
  weeks: { gap: spacing.sm, paddingVertical: spacing.xs },
  weekChip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  weekChipSelected: { backgroundColor: c.primarySurface, borderColor: c.primary },
  weekText: { ...type.label, color: c.textMuted },
  weekTextSelected: { color: c.textInverse },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  day: { ...type.overline, color: c.textFaint },
  dayToday: { color: c.primary },
  startsRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.sm },
  startsText: { ...type.label, color: c.primary },
  weekRange: { ...type.caption, color: c.textMuted, fontWeight: '600' },
  // The date sits in the card's corner as a pill: navy tint ahead, grey once
  // it has passed, solid navy on the day itself.
  dateBubble: {
    backgroundColor: c.primaryTint,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
  },
  dateBubblePast: { backgroundColor: c.surfaceSunken },
  dateBubbleToday: { backgroundColor: c.primarySurface },
  dateBubbleText: { ...type.caption, color: c.primary, fontWeight: '700' },
  dateBubbleTextPast: { color: c.textMuted },
  dateBubbleTextToday: { color: c.textInverse },
  title: { ...type.heading, color: c.text, marginTop: spacing.xs },
  metaRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, flexWrap: 'wrap' },
  body: { ...type.body, color: c.textMuted, marginTop: spacing.sm },
  logButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  pressed: { opacity: 0.7 },
  logText: { ...type.label, color: c.primary },
  logTextRace: { color: c.danger },
  // A race day stands out from the training around it: tinted, bordered, flagged.
  raceCard: { backgroundColor: c.dangerTint, borderWidth: 1, borderColor: c.danger },
  raceKicker: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.sm },
  raceKickerText: { ...type.overline, color: c.danger },
  raceEvents: { gap: 2, marginTop: spacing.sm },
  raceEvent: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, flexWrap: 'wrap' },
  raceEventName: { ...type.bodyStrong, color: c.text },
  raceEventMeta: { ...type.caption, color: c.textMuted },
  results: { gap: 2, marginTop: spacing.md },
  resultsHead: { ...type.overline, color: c.textFaint },
  result: { ...type.body, color: c.text },
  resultTime: { ...type.bodyStrong, color: c.danger },
  liked: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.sm },
  likedText: { ...type.caption, color: c.success, fontWeight: '700' },
});
