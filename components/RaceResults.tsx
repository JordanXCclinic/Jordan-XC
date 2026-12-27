import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Badge } from './Badge';
import { Card } from './Card';
import { EmptyState, LoadingState } from './Screen';
import { useTheme, useThemedStyles } from '../lib/appearance';
import { formatShortDate, localDateKey } from '../lib/format';
import { raceHistory, type EventPr, type MeetResult } from '../lib/race';
import { fetchRunnerRaces } from '../lib/raceSchedule';
import { isSupabaseConfigured } from '../lib/supabase';
import { radius, spacing, type, type Palette } from '../lib/theme';

/**
 * A runner's races, from the races on their training plans: their best time in
 * each event at the top, then every meet. Nothing is typed here; a race's
 * times come from logging it on the Training tab, so the list fills itself.
 */
export function RaceResults({ athleteId, refreshKey = 0 }: { athleteId: string; refreshKey?: number }) {
  const c = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [prs, setPrs] = useState<EventPr[]>([]);
  const [meets, setMeets] = useState<MeetResult[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    const races = await fetchRunnerRaces([athleteId]);
    const history = raceHistory(races, localDateKey(new Date()));
    setPrs(history.prs);
    setMeets(history.meets);
    setLoading(false);
  }, [athleteId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  if (loading) return <LoadingState />;
  if (meets.length === 0) {
    return (
      <EmptyState
        icon="flag-outline"
        message="Races on the training plan show up here, with their times once they are logged."
      />
    );
  }

  return (
    <View style={styles.wrap}>
      {prs.length > 0 ? (
        <Card>
          <View style={styles.prHead}>
            <Ionicons name="trophy" size={18} color={c.accent} />
            <Text style={styles.prTitle}>PRs</Text>
          </View>
          <View style={styles.prGrid}>
            {prs.map((pr) => (
              <View key={pr.event} style={styles.prTile}>
                <Text style={styles.prEvent}>{pr.event}</Text>
                <Text style={styles.prTime}>{pr.time}</Text>
                <Text style={styles.prMeet} numberOfLines={2}>
                  {pr.meet} · {formatShortDate(pr.date)}
                </Text>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      {meets.map((meet) => (
        <Card key={meet.workoutId} accent={meet.upcoming ? 'primary' : undefined}>
          <View style={styles.meetHead}>
            <View style={styles.meetText}>
              <Text style={styles.meetName}>{meet.meet}</Text>
              <Text style={styles.meetDate}>{formatShortDate(meet.date)}</Text>
            </View>
            {meet.upcoming ? (
              <Badge label="Coming up" tone="primary" />
            ) : meet.events.some((e) => e.pr) ? (
              <Badge label="PR" tone="success" />
            ) : null}
          </View>
          {meet.events.map((entry, index) => (
            <View key={index} style={[styles.eventRow, index > 0 && styles.eventDivider]}>
              <View style={styles.eventText}>
                <Text style={styles.eventName}>{entry.event}</Text>
                {entry.meta ? <Text style={styles.eventMeta}>{entry.meta}</Text> : null}
              </View>
              {entry.time ? (
                <View style={styles.timeWrap}>
                  {entry.pr ? <Text style={styles.prTag}>PR</Text> : null}
                  <Text style={styles.time}>{entry.time}</Text>
                </View>
              ) : (
                <Text style={styles.noTime}>{meet.upcoming ? 'Upcoming' : 'No time logged'}</Text>
              )}
            </View>
          ))}
        </Card>
      ))}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    wrap: { gap: spacing.md },
    prHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    prTitle: { ...type.heading, color: c.text },
    prGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
    prTile: {
      flexGrow: 1,
      flexBasis: '45%',
      minWidth: 130,
      backgroundColor: c.primaryTint,
      borderRadius: radius.md,
      padding: spacing.md,
      gap: 2,
    },
    prEvent: { ...type.overline, color: c.primary },
    prTime: { ...type.title, color: c.text },
    prMeet: { ...type.caption, color: c.textMuted },
    meetHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
    meetText: { flex: 1, minWidth: 0 },
    meetName: { ...type.bodyStrong, color: c.text },
    meetDate: { ...type.caption, color: c.textMuted, marginTop: 1 },
    eventRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.sm,
      marginTop: spacing.xs,
    },
    eventDivider: { borderTopWidth: 1, borderTopColor: c.border },
    eventText: { flex: 1, minWidth: 0 },
    eventName: { ...type.body, color: c.text },
    eventMeta: { ...type.caption, color: c.textMuted },
    timeWrap: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    prTag: { ...type.overline, color: c.success },
    time: { ...type.title, color: c.text },
    noTime: { ...type.caption, color: c.textFaint },
  });
