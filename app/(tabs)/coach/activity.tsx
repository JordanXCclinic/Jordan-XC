import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '../../../components/Avatar';
import { Badge } from '../../../components/Badge';
import { Card } from '../../../components/Card';
import { EmptyState, LoadingState, Screen } from '../../../components/Screen';
import { shiftDay, summarizeDay } from '../../../lib/activity';
import { useAuth } from '../../../lib/auth';
import {
  formatDayHeading,
  formatDuration,
  formatPace,
  formatRelative,
  formatShortDate,
  formatSplits,
  formatTime,
  isSameDay,
  localDateKey,
  milesNumber,
} from '../../../lib/format';
import { raceResults, type RaceEvent } from '../../../lib/race';
import { round2, runMiles, warmCoolLines } from '../../../lib/mileage';
import { isSupabaseConfigured, supabase } from '../../../lib/supabase';
import { WORKOUT_LOG_COLUMNS, isCoach, type WorkoutLog } from '../../../lib/types';
import { radius, spacing, type, type Palette } from '../../../lib/theme';
import { useTheme, useThemedStyles } from '../../../lib/appearance';

/** A hard day, as the roster's week view marks it. */
const HARD = 8;

type EmbeddedWorkout = {
  title: string;
  split_labels: string[] | null;
  race: boolean;
  meet: string | null;
  race_events: RaceEvent[] | null;
};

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

  const { role } = useAuth();
  const [day, setDay] = useState(() => localDateKey(new Date()));
  const [runs, setRuns] = useState<Activity[]>([]);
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
      .select(`${WORKOUT_LOG_COLUMNS}, created_at, workouts(title, split_labels, race, meet, race_events)`)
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
                    {results.map((result, index) => (
                      <RunStat key={index} label={result.event} value={result.time} />
                    ))}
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
                {enteredBy ? <Text style={styles.by}>Entered by {enteredBy}</Text> : null}
              </Card>
            );
          })}
        </>
      )}
    </Screen>
  );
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
  });
