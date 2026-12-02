import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from './Button';
import { DurationField } from './DurationField';
import { ChipSelect, TextField } from './Field';
import {
  PLAN_DAYS,
  formatDuration,
  formatPace,
  isSameDay,
  localDateKey,
  milesNumber,
  parseDuration,
  parseLocalDateTime,
} from '../lib/format';
import { weekDays } from '../lib/mileage';
import { formatRaceTime, heatAndHip, parseRaceTime, type RaceEvent } from '../lib/race';
import { mondayOf, planDayToday } from '../lib/training';
import { supabase } from '../lib/supabase';
import { radius, spacing, type, type Palette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/appearance';

const EFFORTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** A run already logged, as the day's list reads it back to be changed. */
export type WorkoutLogEntry = {
  id: string;
  workout_id: string | null;
  /** The planned workout it was logged against, if any. */
  workout_title: string | null;
  logged_on: string;
  // Postgres numeric can come back as a string.
  distance_miles: number | string | null;
  duration_seconds: number | null;
  effort: number | null;
  notes: string | null;
  /** Each rep's time in seconds, for a workout with splits. */
  split_seconds: number[] | null;
  /** The workout's own splits setting, so the boxes come back when editing. */
  workout_split_count: number | null;
  workout_split_label: string | null;
  workout_split_labels: string[] | null;
  /** A race's time for each event, in seconds; null for an event not run. */
  race_seconds: (number | string | null)[] | null;
  /** The race's events, when the workout is a race. */
  workout_race_events: RaceEvent[] | null;
};

function dayLabel(day: Date, today: Date): string {
  if (isSameDay(day, today)) return 'Today';
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (isSameDay(day, yesterday)) return 'Yesterday';
  return `${PLAN_DAYS[planDayToday(day) - 1]} ${day.getDate()}`;
}

/**
 * The days "Which day?" offers.
 *
 * A new run: the last week, today first. A run forgotten yesterday belongs on
 * yesterday's bar of the weekly mileage, not today's.
 *
 * A run being changed: the days of its own week up to today, so one logged on
 * the wrong day can be moved without leaving the week it was in.
 */
function dayOptions(loggedOn: string | null): { value: string; label: string }[] {
  const today = new Date();
  if (!loggedOn) {
    return Array.from({ length: 7 }, (_, back) => {
      const day = new Date();
      day.setDate(day.getDate() - back);
      return { value: localDateKey(day), label: dayLabel(day, today) };
    });
  }
  const logged = parseLocalDateTime(loggedOn, '00:00') ?? today;
  const options = weekDays(mondayOf(logged))
    .filter((day) => day <= today || isSameDay(day, today))
    .map((day) => ({ value: localDateKey(day), label: dayLabel(day, today) }));
  // Never leave the run's own day out, whatever the clock says.
  return options.some((option) => option.value === loggedOn)
    ? options
    : [...options, { value: loggedOn, label: dayLabel(logged, today) }];
}

/**
 * How an athlete says "done" — distance, time, and how hard it felt — or,
 * given an entry, changes or deletes a run they already logged.
 */
export function WorkoutLogForm({
  athleteId,
  workoutId,
  workoutTitle,
  splitCount = null,
  splitLabel = null,
  splitLabels = null,
  raceEvents = null,
  entry,
  onCancel,
  onSaved,
  onDeleted,
}: {
  athleteId: string;
  workoutId: string | null;
  workoutTitle: string | null;
  /** Set when the coach wants each rep's time for this workout. */
  splitCount?: number | null;
  /** What each rep is, like "800m". */
  splitLabel?: string | null;
  /** A ladder: each rep's own distance, in order. */
  splitLabels?: string[] | null;
  /** Set when the workout is a race: one time box for each event. */
  raceEvents?: RaceEvent[] | null;
  /** A run to change. Without one, the form logs a new run. */
  entry?: WorkoutLogEntry;
  onCancel: () => void;
  onSaved: () => void;
  onDeleted?: () => void;
}) {
  const c = useTheme();
  const styles = useThemedStyles(makeStyles);

  const days = dayOptions(entry?.logged_on ?? null);

  const [day, setDay] = useState(entry?.logged_on ?? days[0]!.value);
  const [distance, setDistance] = useState(
    entry?.distance_miles != null ? milesNumber(Number(entry.distance_miles)) : ''
  );
  /** Total seconds from the time wheels, or null when no time was given. */
  const [duration, setDuration] = useState<number | null>(entry?.duration_seconds ?? null);
  const [effort, setEffort] = useState<number | null>(entry?.effort ?? null);
  const [notes, setNotes] = useState(entry?.notes ?? '');
  // One box per rep. A log saved before the coach changed the rep count keeps
  // every time it already has.
  const [splits, setSplits] = useState<string[]>(() =>
    Array.from({ length: Math.max(splitCount ?? 0, entry?.split_seconds?.length ?? 0) }, (_, rep) =>
      formatDuration(entry?.split_seconds?.[rep] ?? null) ?? ''
    )
  );
  const isRace = raceEvents !== null && raceEvents.length > 0;
  // One box per event. A log saved before the coach took an event off keeps
  // every time it already has.
  const [raceTimes, setRaceTimes] = useState<string[]>(() =>
    isRace
      ? Array.from({ length: Math.max(raceEvents.length, entry?.race_seconds?.length ?? 0) }, (_, index) =>
          formatRaceTime(entry?.race_seconds?.[index] ?? null) ?? ''
        )
      : []
  );
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filled in as they go: distance over time, worked out for them.
  const pace = formatPace(distance.trim() ? Number(distance.trim()) : null, duration);

  async function save() {
    const miles = distance.trim() ? Number(distance.trim()) : null;
    if (!workoutId && miles === null) {
      setError('How far did you run? Distance is what this adds to your week.');
      return;
    }
    if (miles !== null && (Number.isNaN(miles) || miles <= 0)) {
      setError('Distance should be a number of miles, like 5 or 6.2.');
      return;
    }

    // The wheels can only give a real time, so there is nothing to check.
    const seconds = duration;

    // Reps are filled from the first one; blank boxes at the end are reps not
    // run, but a gap in the middle would put every later time on the wrong rep.
    const typed = splits.map((split) => split.trim());
    const lastFilled = typed.reduce((last, split, rep) => (split ? rep : last), -1);
    const splitSeconds: number[] = [];
    for (let rep = 0; rep <= lastFilled; rep += 1) {
      if (!typed[rep]) {
        setError(`Fill in rep ${rep + 1}, or leave every rep after it blank.`);
        return;
      }
      const seconds = parseDuration(typed[rep]!);
      if (seconds === null) {
        setError(`Rep ${rep + 1} should look like 2:45.`);
        return;
      }
      splitSeconds.push(seconds);
    }

    // A race: a time for each event run, in the events' order; blank is not run.
    const raceSeconds: (number | null)[] = [];
    for (const [index, typed] of raceTimes.map((time) => time.trim()).entries()) {
      if (!typed) {
        raceSeconds.push(null);
        continue;
      }
      const time = parseRaceTime(typed);
      if (time === null) {
        setError(`${raceEvents?.[index]?.event ?? `Event ${index + 1}`}: write the time like 4:58.32 or 58.3.`);
        return;
      }
      raceSeconds.push(time);
    }
    if (isRace && !raceSeconds.some((time) => time !== null)) {
      setError('Put in your time for at least one event.');
      return;
    }

    setSaving(true);
    setError(null);

    const values = {
      logged_on: day,
      distance_miles: miles,
      duration_seconds: seconds,
      effort,
      notes: notes.trim() || null,
      split_seconds: splitSeconds.length > 0 ? splitSeconds : null,
      race_seconds: isRace ? raceSeconds : null,
    };
    const { error: saveError } = entry
      ? await supabase.from('workout_logs').update(values).eq('id', entry.id)
      : await supabase
          .from('workout_logs')
          .insert({ athlete_id: athleteId, workout_id: workoutId, ...values });

    setSaving(false);
    if (saveError) {
      setError(saveError.message);
      return;
    }
    onSaved();
  }

  async function remove() {
    if (!entry) return;
    setDeleting(true);
    setError(null);
    const { error: deleteError } = await supabase.from('workout_logs').delete().eq('id', entry.id);
    setDeleting(false);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    onDeleted?.();
  }

  return (
    <>
      <View style={styles.kickerRow}>
        {isRace ? <Ionicons name="flag" size={14} color={c.danger} /> : null}
        <Text style={[styles.kicker, isRace && styles.raceKicker]}>
          {isRace
            ? entry
              ? 'Change your results'
              : 'Log your race'
            : entry
              ? 'Change this run'
              : workoutId
                ? 'Log this workout'
                : 'Log a run'}
        </Text>
      </View>
      <Text style={styles.title}>{workoutTitle ?? 'A run of your own'}</Text>

      <ChipSelect label="Which day?" options={days} value={day} onChange={setDay} />

      {isRace ? (
        <View style={styles.splitsBlock}>
          <Text style={styles.label}>Your times</Text>
          <Text style={styles.hint}>
            Each event’s time, like 4:58.32 or 58.3. Leave any event you didn’t run blank.
          </Text>
          {raceTimes.map((time, index) => {
            const event = raceEvents[index];
            const meta = event ? heatAndHip(event) : '';
            return (
              <TextField
                key={index}
                label={`${event?.event ?? `Event ${index + 1}`}${meta ? ` · ${meta}` : ''}`}
                value={time}
                onChangeText={(next) =>
                  setRaceTimes((current) => current.map((value, i) => (i === index ? next : value)))
                }
                placeholder={index === 0 ? '4:58.32' : '2:10.4'}
                keyboardType="numbers-and-punctuation"
              />
            );
          })}
        </View>
      ) : null}

      <TextField
        label={isRace ? 'Miles today' : 'Distance (miles)'}
        required={!workoutId}
        value={distance}
        onChangeText={setDistance}
        placeholder={isRace ? '5' : '6.2'}
        hint={isRace ? 'Optional. Warm-up, races and cool-down together, for your weekly miles.' : undefined}
        keyboardType="decimal-pad"
      />
      {!isRace ? <DurationField label="Time" value={duration} onChange={setDuration} /> : null}

      {pace && !isRace ? (
        <View style={styles.pace} accessibilityLiveRegion="polite">
          <Ionicons name="speedometer-outline" size={18} color={c.primary} />
          <Text style={styles.paceText}>
            Pace <Text style={styles.paceValue}>{pace}</Text>
          </Text>
        </View>
      ) : null}

      {splits.length > 0 ? (
        <View style={styles.splitsBlock}>
          <Text style={styles.label}>
            {splitLabels && splitLabels.length > 0
              ? 'Splits · ladder'
              : `Splits${splitLabel ? ` · ${splits.length} × ${splitLabel}` : ''}`}
          </Text>
          <Text style={styles.hint}>Each rep’s time, like 2:45. Leave the end blank for reps you didn’t run.</Text>
          <View style={styles.splits}>
            {splits.map((split, rep) => (
              <View key={rep} style={styles.split}>
                <TextField
                  label={splitLabels?.[rep] ? `Rep ${rep + 1} · ${splitLabels[rep]}` : `Rep ${rep + 1}`}
                  value={split}
                  onChangeText={(next) =>
                    setSplits((current) => current.map((value, index) => (index === rep ? next : value)))
                  }
                  placeholder="2:45"
                  keyboardType="numbers-and-punctuation"
                />
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.effortBlock}>
        <Text style={styles.label}>How hard did it feel?</Text>
        <View style={styles.efforts}>
          {EFFORTS.map((value) => {
            const selected = effort === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`Effort ${value} of 10`}
                onPress={() => setEffort(selected ? null : value)}
                style={[styles.effort, selected && styles.effortSelected]}
              >
                <Text style={[styles.effortText, selected && styles.effortTextSelected]}>
                  {value}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.hint}>1 is easy, 10 is all out.</Text>
      </View>

      <TextField
        label="Notes for your coach"
        value={notes}
        onChangeText={setNotes}
        placeholder={
          isRace
            ? 'Went out too fast in the mile. Felt strong in the 800.'
            : 'Legs felt heavy on the last two miles.'
        }
        multiline
      />

      {error ? (
        <View style={styles.error}>
          <Ionicons name="alert-circle" size={16} color={c.danger} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <Button label="Cancel" variant="secondary" onPress={onCancel} style={styles.action} />
        <Button
          label={entry ? 'Save changes' : 'Save'}
          loading={saving}
          disabled={deleting}
          onPress={save}
          style={styles.action}
        />
      </View>

      {entry ? (
        confirmingDelete ? (
          <View style={styles.confirm}>
            <Text style={styles.confirmText}>
              {isRace
                ? 'Delete these results? The coach no longer sees your times or notes.'
                : 'Delete this run? It comes off the week’s miles, and the coach no longer sees it.'}
            </Text>
            <View style={styles.actions}>
              <Button
                label="Keep it"
                variant="secondary"
                onPress={() => setConfirmingDelete(false)}
                style={styles.action}
              />
              <Button
                label="Delete"
                variant="danger"
                loading={deleting}
                onPress={remove}
                style={styles.action}
              />
            </View>
          </View>
        ) : (
          <Button
            label={isRace ? 'Delete these results' : 'Delete this run'}
            variant="ghost"
            icon="trash-outline"
            disabled={saving}
            onPress={() => setConfirmingDelete(true)}
          />
        )
      ) : null}
    </>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    kicker: { ...type.overline, color: c.primary },
    kickerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    raceKicker: { color: c.danger },
    title: { ...type.title, color: c.text, marginTop: -spacing.sm },
    label: { ...type.label, color: c.text },
    hint: { ...type.caption, color: c.textFaint },
    effortBlock: { gap: spacing.sm },
    efforts: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    effort: {
      width: 40,
      height: 40,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    effortSelected: { backgroundColor: c.primarySurface, borderColor: c.primary },
    effortText: { ...type.bodyStrong, color: c.textMuted },
    effortTextSelected: { color: c.textInverse },
    error: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
    errorText: { ...type.caption, color: c.danger, flex: 1 },
    actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
    action: { flex: 1 },
    confirm: {
      gap: spacing.sm,
      padding: spacing.lg,
      borderRadius: radius.lg,
      backgroundColor: c.dangerTint,
    },
    confirmText: { ...type.body, color: c.text },
    pace: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radius.md,
      backgroundColor: c.primaryTint,
      marginTop: -spacing.sm,
    },
    paceText: { ...type.body, color: c.text },
    paceValue: { ...type.bodyStrong, color: c.primary },
    splitsBlock: { gap: spacing.sm },
    splits: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    split: { width: '30%', minWidth: 90 },
  });
