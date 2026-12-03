import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card } from '../../../components/Card';
import { EmptyState, LoadingState, Screen, SectionHeader } from '../../../components/Screen';
import { useAuth } from '../../../lib/auth';
import { formatDayHeading, isSameDay } from '../../../lib/format';
import { fetchUpcomingRaces } from '../../../lib/raceSchedule';
import type { RaceDay, RaceEntry } from '../../../lib/race';
import { isSupabaseConfigured } from '../../../lib/supabase';
import { isCoach } from '../../../lib/types';
import { radius, spacing, type, type Palette } from '../../../lib/theme';
import { useTheme, useThemedStyles } from '../../../lib/appearance';

/** "in 2 days", for beside the date. Today and tomorrow say so in the heading. */
function daysAway(date: Date, today: Date): string | null {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.round((date.getTime() - start.getTime()) / 86_400_000);
  return days >= 2 ? `in ${days} days` : null;
}

/**
 * Every race still to come on any plan, in one place: by date, then meet, then
 * runner, with each runner's events, heats and hip numbers. Tapping a runner
 * opens their plan on the race's week, where the race is changed.
 */
export default function UpcomingRaces() {
  const c = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { role } = useAuth();

  const [days, setDays] = useState<RaceDay[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured || !isCoach(role)) {
      setDays([]);
      return;
    }
    const result = await fetchUpcomingRaces();
    setError(result.error);
    setDays(result.days);
  }, [role]);

  // Back from a plan where a race was changed: show it as it is now.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  if (!isCoach(role)) {
    return (
      <Screen inStack title="Upcoming races">
        <EmptyState icon="lock-closed-outline" message="Coach tools are for clinic staff only." />
      </Screen>
    );
  }

  const today = new Date();
  const meets = (days ?? []).reduce((sum, day) => sum + day.meets.length, 0);
  const runners = (days ?? []).reduce(
    (sum, day) => sum + day.meets.reduce((n, meet) => n + meet.runners.length, 0),
    0
  );

  return (
    <Screen
      inStack
      title="Upcoming races"
      subtitle={
        days && days.length > 0
          ? `${meets} ${meets === 1 ? 'meet' : 'meets'} · ${runners} ${runners === 1 ? 'race entry' : 'race entries'}`
          : 'Every race on a plan, soonest first.'
      }
      onRefresh={load}
    >
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {days === null ? (
        <LoadingState />
      ) : days.length === 0 ? (
        <EmptyState
          icon="flag-outline"
          message="No races coming up. Turn on Race for a day on a training plan and it shows here."
        />
      ) : (
        days.map((day) => {
          const away = daysAway(day.date, today);
          return (
            <View key={day.key} style={styles.day}>
              <SectionHeader
                title={formatDayHeading(day.date)}
                action={
                  away || isSameDay(day.date, today) ? (
                    <Text style={[styles.away, isSameDay(day.date, today) && styles.awayToday]}>
                      {away ?? 'Race day'}
                    </Text>
                  ) : undefined
                }
              />
              {day.meets.map((meet) => (
                <Card key={meet.meet} accent="danger" style={styles.meetCard}>
                  <View style={styles.meetHead}>
                    <Ionicons name="flag" size={16} color={c.danger} />
                    <Text style={styles.meetName}>{meet.meet}</Text>
                  </View>
                  <Text style={styles.meetMeta}>
                    {meet.runners.length} {meet.runners.length === 1 ? 'runner' : 'runners'}
                  </Text>

                  <View style={styles.columns}>
                    <Text style={[styles.columnHead, styles.colEvent]}>Event</Text>
                    <Text style={[styles.columnHead, styles.colSmall]}>Heat</Text>
                    <Text style={[styles.columnHead, styles.colSmall]}>Hip #</Text>
                  </View>

                  {meet.runners.map((runner, index) => (
                    <RunnerRows key={`${runner.athleteId}-${index}`} runner={runner} />
                  ))}
                </Card>
              ))}
            </View>
          );
        })
      )}
    </Screen>
  );
}

function RunnerRows({ runner }: { runner: RaceEntry }) {
  const c = useTheme();
  const styles = useThemedStyles(makeStyles);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${runner.name}: ${runner.events.map((e) => e.event).join(', ') || 'no events yet'}. Open their plan.`}
      onPress={() =>
        router.push({
          pathname: '/(tabs)/coach/plans/[id]',
          params: { id: runner.planId, week: String(runner.week) },
        })
      }
      style={({ pressed }) => [styles.runner, pressed && styles.pressed]}
    >
      <View style={styles.runnerHead}>
        <Text style={styles.runnerName} numberOfLines={1}>
          {runner.name}
        </Text>
        <Ionicons name="chevron-forward" size={16} color={c.textFaint} />
      </View>
      {runner.events.length === 0 ? (
        <Text style={styles.noEvents}>No events added yet</Text>
      ) : (
        runner.events.map((event, index) => (
          <View key={index} style={styles.eventRow}>
            <Text style={[styles.eventName, styles.colEvent]}>{event.event}</Text>
            <Text style={[styles.eventValue, styles.colSmall, !event.heat && styles.blank]}>{event.heat ?? '–'}</Text>
            <Text style={[styles.eventValue, styles.colSmall, !event.hip && styles.blank]}>{event.hip ?? '–'}</Text>
          </View>
        ))
      )}
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    error: { ...type.caption, color: c.danger },
    day: { gap: spacing.md },
    away: { ...type.caption, color: c.textMuted, fontWeight: '600' },
    awayToday: { color: c.danger },
    meetCard: { backgroundColor: c.dangerTint, borderWidth: 1, borderColor: c.danger },
    meetHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    meetName: { ...type.heading, color: c.text, flex: 1 },
    meetMeta: { ...type.caption, color: c.textMuted, marginTop: 2 },
    columns: {
      flexDirection: 'row',
      marginTop: spacing.md,
      paddingBottom: spacing.xs,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    columnHead: { ...type.overline, color: c.textFaint },
    colEvent: { flex: 2 },
    colSmall: { flex: 1, textAlign: 'center' },
    runner: {
      paddingVertical: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
      gap: 2,
      borderRadius: radius.sm,
    },
    pressed: { opacity: 0.7 },
    runnerHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
    runnerName: { ...type.bodyStrong, color: c.text, flex: 1 },
    noEvents: { ...type.caption, color: c.textMuted },
    eventRow: { flexDirection: 'row', alignItems: 'center' },
    eventName: { ...type.body, color: c.text },
    eventValue: { ...type.bodyStrong, color: c.text },
    blank: { color: c.textFaint, fontWeight: '400' },
  });
