import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '../../../components/Avatar';
import { Badge } from '../../../components/Badge';
import { Card } from '../../../components/Card';
import { EmptyState, LoadingState, Screen } from '../../../components/Screen';
import { headsUp, planDayFor, shiftDay, summarizeDay, type Assignment } from '../../../lib/activity';
import { likedLine } from '../../../lib/likes';
import { fetchLikes, likeRun, unlikeRun } from '../../../lib/runLikes';
import { useAuth } from '../../../lib/auth';
import {
  formatDayHeading,
  formatDuration,
  formatMileRange,
  formatPace,
  formatRelative,
  formatShortDate,
  formatSplits,
  formatTime,
  isSameDay,
  localDateKey,
  milesNumber,
  splitsLabel,
} from '../../../lib/format';
import { heatAndHip, raceResults, type RaceEvent } from '../../../lib/race';
import { round2, runMiles, warmCoolLines } from '../../../lib/mileage';
import { isSupabaseConfigured, supabase } from '../../../lib/supabase';
import { WORKOUT_LOG_COLUMNS, isCoach, type RunLike, type WorkoutLog } from '../../../lib/types';
import { radius, spacing, type, type Palette } from '../../../lib/theme';
import { useTheme, useThemedStyles } from '../../../lib/appearance';

/** A hard day, as the roster's week view marks it. */
const HARD = 8;

/** The plan's workout a run was logged against: what the coach asked for. */
type EmbeddedWorkout = {
  title: string;
  description: string | null;
  distance_miles: number | null;
  distance_miles_max: number | null;
  intensity: string | null;
  split_count: number | null;
  split_label: string | null;
  split_labels: string[] | null;
  race: boolean;
  meet: string | null;
  race_events: RaceEvent[] | null;
  rest: boolean;
};

const PLAN_FIELDS =
  'title, description, distance_miles, distance_miles_max, intensity, split_count, '
  + 'split_label, split_labels, race, meet, race_events, rest';
const EMBED = `workouts(${PLAN_FIELDS})`;

type Activity = WorkoutLog & {
  created_at: string;
  // A many-to-one embed, which PostgREST returns as an object; read an array
  // too rather than trust the inference.
  workouts: EmbeddedWorkout | EmbeddedWorkout[] | null;
};

type Person = { id: string; full_name: string; role: string };

const workoutOf = (run: Activity) => (Array.isArray(run.workouts) ? run.workouts[0] : run.workouts) ?? null;

/** "2026-11-29" as a date at local midnight. */
const dateOf = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y!, m! - 1, d!);
};

/**
 * Every run the clinic logged on one day, newest first, like a club's activity
 * feed. Opens on today; the arrows step back through earlier days.
 */
export default function Activities() {

  const c = useTheme();

  const styles = useThemedStyles(makeStyles);

  const { role, profile } = useAuth();
  const [day, setDay] = useState(() => localDateKey(new Date()));
  const [runs, setRuns] = useState<Activity[]>([]);
  /** Each run's likes, by run id: a coach's thumbs-up that the runner sees. */
  const [likes, setLikes] = useState<Record<string, RunLike[]>>({});
  /**
   * The plan's workout for the day, by run id, for runs logged without tapping
   * a workout (Log a run on the Me tab), so the coach still sees what was planned.
   */
  const [planFor, setPlanFor] = useState<Record<string, EmbeddedWorkout>>({});
  const [likeError, setLikeError] = useState<string | null>(null);
  const [people, setPeople] = useState<Record<string, Person>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const today = localDateKey(new Date());
  const isToday = day === today;

  const load = useCallback(async () => {
    if (!isSupabaseConfigured || !isCoach(role)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const { data, error: loadError } = await supabase
      .from('workout_logs')
      .select(`${WORKOUT_LOG_COLUMNS}, created_at, ${EMBED}`)
      .eq('logged_on', day)
      .order('created_at', { ascending: false })
      .limit(300);

    if (loadError) {
      setError('The runs did not load. Pull down to try again.');
      setLoading(false);
      return;
    }

    const rows = (data as Activity[] | null) ?? [];
    setRuns(rows);
    setLikes(await fetchLikes(rows.map((run) => run.id)));
    setPlanFor(await plansForUnlinked(rows.filter((run) => !workoutOf(run))));
    setLikeError(null);

    // Runners and any parent who entered a run for them, in one query.
    const ids = [...new Set(rows.flatMap((run) => [run.athlete_id, run.logged_by]).filter(Boolean))] as string[];
    if (ids.length > 0) {
      const { data: found } = await supabase.from('profiles').select('id, full_name, role').in('id', ids);
      const map: Record<string, Person> = {};
      for (const person of (found as Person[] | null) ?? []) map[person.id] = person;
      setPeople(map);
    } else {
      setPeople({});
    }
    setLoading(false);
  }, [day, role]);

  // Fresh every time the screen comes back into view, as runs come in all day.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const me = profile?.id;
  const likedByMe = (runId: string) => (likes[runId] ?? []).some((like) => like.coach_id === me);

  /** Like or take back a like. Shown at once, and put back if it does not save. */
  async function toggleLike(runId: string) {
    if (!me) return;
    const liked = likedByMe(runId);
    setLikeError(null);
    setLikes((all) => ({
      ...all,
      [runId]: liked
        ? (all[runId] ?? []).filter((like) => like.coach_id !== me)
        : [
            ...(all[runId] ?? []),
            { log_id: runId, coach_id: me, coach_name: profile?.full_name ?? '', created_at: new Date().toISOString() },
          ],
    }));
    const failed = liked ? await unlikeRun(runId, me) : await likeRun(runId, me);
    if (failed) {
      setLikeError(failed);
      setLikes(await fetchLikes(runs.map((run) => run.id)));
    }
  }

  if (!isCoach(role)) {
    return (
      <Screen inStack title="Activities">
        <EmptyState icon="lock-closed-outline" message="The activity feed is for clinic staff only." />
      </Screen>
    );
  }

  const summary = summarizeDay(runs);
  const date = dateOf(day);

  function when(run: Activity): string {
    const at = new Date(run.created_at);
    if (!isSameDay(at, date)) return `Logged ${formatShortDate(at)}`;
    return isToday ? formatRelative(at) : formatTime(at);
  }

  return (
    <Screen
      inStack
      title={isToday ? 'Today’s activities' : formatDayHeading(date)}
      subtitle={
        isSupabaseConfigured && !loading
          ? summary.runs === 0
            ? 'No runs logged yet'
            : `${summary.runs} ${summary.runs === 1 ? 'run' : 'runs'} from ${summary.runners} ${summary.runners === 1 ? 'runner' : 'runners'}`
          : undefined
      }
      onRefresh={load}
    >
      <View style={styles.dayNav}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous day"
          hitSlop={8}
          onPress={() => setDay((d) => shiftDay(d, -1))}
          style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={20} color={c.primary} />
        </Pressable>
        <View style={styles.dayLabel}>
          <Text style={styles.dayName}>{isToday ? 'Today' : formatDayHeading(date)}</Text>
          <Text style={styles.dayDate}>
            {date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next day"
          accessibilityState={{ disabled: isToday }}
          disabled={isToday}
          hitSlop={8}
          onPress={() => setDay((d) => shiftDay(d, 1))}
          style={({ pressed }) => [styles.navButton, isToday && styles.navDisabled, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-forward" size={20} color={isToday ? c.textFaint : c.primary} />
        </Pressable>
      </View>

      {!isSupabaseConfigured ? (
        <EmptyState icon="pulse-outline" message="Runs your athletes log show up here as they come in." />
      ) : loading && runs.length === 0 ? (
        <LoadingState />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : runs.length === 0 ? (
        <EmptyState
          icon="pulse-outline"
          message={
            isToday
              ? 'Nobody has logged a run yet today. Runs show up here as athletes log them.'
              : 'Nobody logged a run on this day.'
          }
        />
      ) : (
        <>
          <View style={styles.summary}>
            <SummaryStat label={summary.runs === 1 ? 'Run' : 'Runs'} value={String(summary.runs)} />
            <SummaryStat label={summary.runners === 1 ? 'Runner' : 'Runners'} value={String(summary.runners)} />
            <SummaryStat label="Miles" value={milesNumber(summary.miles)} />
          </View>
          {me ? (
            <Text style={styles.likedSummary}>
              {(() => {
                const done = runs.filter((run) => likedByMe(run.id)).length;
                return done === runs.length
                  ? `You’ve liked every run${isToday ? ' today' : ''}.`
                  : `You’ve liked ${done} of ${runs.length}. Tap Like so each runner knows you saw it.`;
              })()}
            </Text>
          ) : null}
          {likeError ? <Text style={styles.error}>{likeError}</Text> : null}
          {(() => {
            const flagged = runs.filter((run) =>
              headsUp(run.effort, (workoutOf(run) ?? planFor[run.id] ?? null)?.intensity)
            ).length;
            return flagged > 0 ? (
              <View style={styles.flagSummary}>
                <Ionicons name="alert-circle" size={18} color={c.warning} />
                <Text style={styles.flagText}>
                  {flagged} {flagged === 1 ? 'run' : 'runs'} to look at: much harder than planned
                </Text>
              </View>
            ) : null;
          })()}

          {runs.map((run) => {
            const person = people[run.athlete_id];
            const name = person?.full_name ?? 'An athlete';
            const workout = workoutOf(run);
            const pace = formatPace(run.distance_miles, run.duration_seconds);
            const time = formatDuration(run.duration_seconds);
            const miles = run.distance_miles !== null ? milesNumber(Number(run.distance_miles)) : null;
            const splits = formatSplits(run.split_seconds, workout?.split_labels ?? null);
            const warmCool = warmCoolLines(run);
            const race = workout?.race ?? false;
            const results = race ? raceResults(workout?.race_events, run.race_seconds) : [];
            // The workout the run was logged against, or failing that the
            // runner's plan for that day.
            const fromDay = workout ? null : (planFor[run.id] ?? null);
            const plan = workout ?? fromDay;
            const planned = plan && !(workout && race) ? plannedLine(plan) : null;
            const flag = headsUp(run.effort, plan?.intensity);
            const runLikes = likes[run.id] ?? [];
            const mine = likedByMe(run.id);
            const likedBy = likedLine(runLikes);
            const enteredBy =
              run.logged_by && run.logged_by !== run.athlete_id
                ? (people[run.logged_by]?.full_name ?? 'a parent')
                : null;
            return (
              <Card
                key={run.id}
                accent={race ? 'danger' : undefined}
                style={race ? styles.raceCard : undefined}
                onPress={() =>
                  router.push({ pathname: '/(tabs)/coach/roster/[id]', params: { id: run.athlete_id } })
                }
              >
                {flag ? (
                  <View style={styles.flag} accessibilityRole="alert">
                    <Ionicons name="alert-circle" size={18} color={c.warning} />
                    <Text style={styles.flagText}>Heads-up: {flag}</Text>
                  </View>
                ) : null}
                <View style={styles.head}>
                  <Avatar name={name} size={44} />
                  <View style={styles.headText}>
                    <Text style={styles.name} numberOfLines={1}>
                      {name}
                    </Text>
                    <Text style={styles.when} numberOfLines={1}>
                      {when(run)}
                      {person?.role === 'private_client' ? ' · One-on-one' : ''}
                    </Text>
                  </View>
                  {run.effort !== null ? (
                    <Badge label={`Effort ${run.effort}/10`} tone={run.effort >= HARD ? 'danger' : 'primary'} />
                  ) : null}
                </View>

                {race ? (
                  <View style={styles.raceKicker}>
                    <Ionicons name="flag" size={14} color={c.danger} />
                    <Text style={styles.raceKickerText}>Race</Text>
                  </View>
                ) : null}
                <Text style={[styles.title, race && styles.raceTitle]}>
                  {race ? (workout?.meet ?? workout?.title) : (workout?.title ?? 'Run')}
                </Text>

                {results.length > 0 ? (
                  <View style={styles.stats}>
                    {results.map((result, index) => {
                      const entry = workout?.race_events?.find((e) => e.event === result.event);
                      const meta = entry ? heatAndHip(entry) : '';
                      return (
                        <RunStat key={index} label={meta ? `${result.event} · ${meta}` : result.event} value={result.time} />
                      );
                    })}
                  </View>
                ) : null}

                {results.length > 0 && !miles && !time ? null : miles || time || pace ? (
                  <View style={styles.stats}>
                    {miles ? <RunStat label={warmCool.length > 0 ? 'Workout' : 'Distance'} value={miles} unit="mi" /> : null}
                    {time ? <RunStat label="Time" value={time} /> : null}
                    {pace ? <RunStat label="Pace" value={pace.replace(' /mi', '')} unit="/mi" /> : null}
                  </View>
                ) : (
                  <Text style={styles.marked}>Marked done</Text>
                )}

                {splits ? <Text style={styles.splits}>Splits: {splits}</Text> : null}
                {warmCool.length > 0 ? (
                  <View style={styles.warmCool}>
                    {warmCool.map((line) => (
                      <Text key={line} style={styles.splits}>
                        {line}
                      </Text>
                    ))}
                    <Text style={styles.dayTotal}>{milesNumber(round2(runMiles(run)))} mi in all</Text>
                  </View>
                ) : null}
                {run.notes ? (
                  <View style={styles.note}>
                    <Text style={styles.noteText}>{run.notes}</Text>
                  </View>
                ) : null}
                {planned || plan?.description || fromDay ? (
                  <View style={styles.planned}>
                    <Text style={styles.plannedLabel}>{fromDay ? 'PLANNED FOR THIS DAY' : 'PLANNED'}</Text>
                    {fromDay ? (
                      <Text style={styles.plannedTitle}>
                        {fromDay.rest ? 'Rest day' : fromDay.race ? `Race: ${fromDay.meet ?? fromDay.title}` : fromDay.title}
                      </Text>
                    ) : null}
                    {planned ? <Text style={styles.plannedLine}>{planned}</Text> : null}
                    {plan?.description ? (
                      <View style={styles.details}>
                        <Text style={styles.detailsLabel}>Details</Text>
                        <Text style={styles.plannedText}>{plan.description}</Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}
                {enteredBy ? <Text style={styles.by}>Entered by {enteredBy}</Text> : null}

                <View style={styles.actions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: mine }}
                    accessibilityLabel={mine ? `Take back your like on ${name}’s run` : `Like ${name}’s run`}
                    hitSlop={6}
                    onPress={() => void toggleLike(run.id)}
                    style={({ pressed }) => [styles.like, mine && styles.likeOn, pressed && styles.pressed]}
                  >
                    <Ionicons name={mine ? 'thumbs-up' : 'thumbs-up-outline'} size={17} color={mine ? c.textInverse : c.primary} />
                    <Text style={[styles.likeText, mine && styles.likeTextOn]}>{mine ? 'Liked' : 'Like'}</Text>
                  </Pressable>
                  <Text style={styles.likedBy} numberOfLines={2}>
                    {likedBy ?? ''}
                  </Text>
                  <View style={styles.profileLink}>
                    <Text style={styles.profileLinkText}>View profile</Text>
                    <Ionicons name="chevron-forward" size={16} color={c.primary} />
                  </View>
                </View>
              </Card>
            );
          })}
        </>
      )}
    </Screen>
  );
}

/**
 * For runs not logged against a workout, the runner's planned workout for
 * that day, by run id: the plan they were on then, its week and weekday.
 */
async function plansForUnlinked(runs: Activity[]): Promise<Record<string, EmbeddedWorkout>> {
  const found: Record<string, EmbeddedWorkout> = {};
  if (runs.length === 0) return found;
  const athletes = [...new Set(runs.map((run) => run.athlete_id))];
  const { data: assigned } = await supabase
    .from('plan_assignments')
    .select('athlete_id, plan_id, starts_on')
    .in('athlete_id', athletes);
  const picks = runs
    .map((run) => ({ run, day: planDayFor((assigned as Assignment[] | null) ?? [], run.athlete_id, run.logged_on) }))
    .filter((pick): pick is { run: Activity; day: NonNullable<typeof pick.day> } => pick.day !== null);
  if (picks.length === 0) return found;
  const { data: rows } = await supabase
    .from('workouts')
    .select(`plan_id, week_number, day_of_week, ${PLAN_FIELDS}`)
    .in('plan_id', [...new Set(picks.map((pick) => pick.day.planId))])
    .in('week_number', [...new Set(picks.map((pick) => pick.day.week))]);
  type Row = EmbeddedWorkout & { plan_id: string; week_number: number; day_of_week: number };
  for (const { run, day } of picks) {
    const match = ((rows as Row[] | null) ?? []).find(
      (row) => row.plan_id === day.planId && row.week_number === day.week && row.day_of_week === day.day
    );
    if (match) found[run.id] = match;
  }
  return found;
}

/** What the coach planned for the day: "6 mi · Hard · 4 × 1200, 3 × 300". */
function plannedLine(workout: EmbeddedWorkout): string | null {
  if (workout.rest) return null;
  const parts = [
    formatMileRange(workout.distance_miles, workout.distance_miles_max),
    workout.intensity,
    workout.split_count ? splitsLabel(workout) : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.summaryStat}>
      <Text style={styles.summaryValue}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

function RunStat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>
        {value}
        {unit ? <Text style={styles.statUnit}> {unit}</Text> : null}
      </Text>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    dayNav: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
      backgroundColor: c.surface,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.sm,
    },
    navButton: {
      width: 40,
      height: 40,
      borderRadius: radius.pill,
      backgroundColor: c.primaryTint,
      alignItems: 'center',
      justifyContent: 'center',
    },
    navDisabled: { backgroundColor: 'transparent' },
    pressed: { opacity: 0.7 },
    dayLabel: { flex: 1, alignItems: 'center' },
    dayName: { ...type.bodyStrong, color: c.text },
    dayDate: { ...type.caption, color: c.textMuted },
    error: { ...type.caption, color: c.danger },
    summary: { flexDirection: 'row', gap: spacing.md },
    summaryStat: {
      flex: 1,
      backgroundColor: c.primarySurface,
      borderRadius: radius.lg,
      paddingVertical: spacing.md,
      alignItems: 'center',
      gap: 2,
    },
    summaryValue: { ...type.title, color: c.textInverse },
    summaryLabel: { ...type.caption, color: c.textOnPrimary },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    headText: { flex: 1, minWidth: 0 },
    name: { ...type.bodyStrong, color: c.text },
    when: { ...type.caption, color: c.textMuted, marginTop: 1 },
    title: { ...type.heading, color: c.text, marginTop: spacing.md },
    raceCard: { backgroundColor: c.dangerTint, borderWidth: 1, borderColor: c.danger },
    raceKicker: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.md },
    raceKickerText: { ...type.overline, color: c.danger },
    raceTitle: { marginTop: spacing.xs },
    stats: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.xl, rowGap: spacing.sm, marginTop: spacing.sm },
    stat: { gap: 2 },
    statLabel: { ...type.caption, color: c.textMuted },
    statValue: { ...type.title, color: c.text },
    statUnit: { ...type.caption, color: c.textMuted },
    marked: { ...type.body, color: c.textMuted, marginTop: spacing.xs },
    splits: { ...type.caption, color: c.textMuted, marginTop: spacing.sm },
    warmCool: { marginTop: spacing.xs },
    dayTotal: { ...type.caption, color: c.text, fontWeight: '700', marginTop: spacing.xs },
    note: {
      marginTop: spacing.md,
      backgroundColor: c.surface,
      borderRadius: radius.md,
      borderLeftWidth: 3,
      borderLeftColor: c.primary,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    noteText: { ...type.body, color: c.text },
    by: { ...type.caption, color: c.textFaint, marginTop: spacing.sm },
    likedSummary: { ...type.caption, color: c.textMuted },
    flag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: c.warningTint,
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      marginBottom: spacing.md,
    },
    flagSummary: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: c.warningTint,
      borderRadius: radius.lg,
      padding: spacing.md,
    },
    flagText: { ...type.label, color: c.warning, flex: 1 },
    planned: {
      marginTop: spacing.md,
      backgroundColor: c.primaryTint,
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      gap: 2,
    },
    plannedLabel: { ...type.overline, color: c.primary },
    plannedLine: { ...type.bodyStrong, color: c.text },
    plannedTitle: { ...type.bodyStrong, color: c.text },
    details: { marginTop: spacing.xs, gap: 2 },
    detailsLabel: { ...type.caption, color: c.textMuted, fontWeight: '700' },
    plannedText: { ...type.body, color: c.text },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      marginTop: spacing.md,
      paddingTop: spacing.md,
      borderTopWidth: 1,
      borderTopColor: c.border,
    },
    like: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      minHeight: 36,
      borderRadius: radius.pill,
      borderWidth: 1.5,
      borderColor: c.primary,
    },
    likeOn: { backgroundColor: c.primary },
    likeText: { ...type.label, color: c.primary },
    likeTextOn: { color: c.textInverse },
    likedBy: { ...type.caption, color: c.textMuted, flex: 1, minWidth: 0 },
    profileLink: { flexDirection: 'row', alignItems: 'center', gap: 2 },
    profileLinkText: { ...type.label, color: c.primary },
  });
