import { useCallback, useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { Badge, type Tone } from '../../components/Badge';
import { Card } from '../../components/Card';
import { MapLink } from '../../components/MapLink';
import { EmptyState, LoadingState, Screen } from '../../components/Screen';
import { SegmentedControl } from '../../components/SegmentedControl';
import { useAthlete } from '../../lib/athlete';
import { firstName, formatDayHeading, formatTime, localDateKey } from '../../lib/format';
import { heatAndHip, raceResults } from '../../lib/race';
import { fetchRunnerRaces, type ScheduledRace } from '../../lib/raceSchedule';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { PRACTICE_COLUMNS, type Practice } from '../../lib/types';
import { spacing, type, type Palette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/appearance';

type Range = 'upcoming' | 'past';

const STATUS: Record<Practice['status'], { label: string; tone: Tone } | null> = {
  scheduled: null,
  moved: { label: 'Changed', tone: 'warning' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
};

export default function Schedule() {

  const c = useTheme();

  const styles = useThemedStyles(makeStyles);

  // A runner's own races, or every runner a parent looks after. Staff have
  // none here: theirs is the Upcoming races list on the Coach tab.
  const { athletes } = useAthlete();
  const runnerIds = useMemo(() => athletes.map((athlete) => athlete.id), [athletes]);
  const runnerKey = runnerIds.join(',');
  const names = useMemo(
    () => Object.fromEntries(athletes.map((athlete) => [athlete.id, firstName(athlete.full_name)])),
    [athletes]
  );

  const [range, setRange] = useState<Range>('upcoming');
  const [practices, setPractices] = useState<Practice[]>([]);
  const [races, setRaces] = useState<ScheduledRace[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);

    const now = new Date().toISOString();
    const query = supabase.from('practices').select(PRACTICE_COLUMNS).limit(60);

    const [{ data }, allRaces] = await Promise.all([
      range === 'upcoming'
        ? query.gte('starts_at', now).order('starts_at', { ascending: true })
        : query.lt('starts_at', now).order('starts_at', { ascending: false }),
      fetchRunnerRaces(runnerKey ? runnerKey.split(',') : []),
    ]);

    // A race has a date but no start time, so it stays under Upcoming for the
    // whole of race day and moves to Past the day after.
    const today = localDateKey(new Date());
    setRaces(
      range === 'upcoming'
        ? allRaces.filter((race) => race.key >= today)
        : allRaces.filter((race) => race.key < today).reverse()
    );
    setPractices((data as Practice[] | null) ?? []);
    setLoading(false);
  }, [range, runnerKey]);

  useEffect(() => {
    void load();
  }, [load]);

  // Practices and meets read as a diary, so they are grouped under one heading
  // per day rather than repeating the date on every card. On a day with both,
  // the meet comes first: it is what the day is about.
  const days = useMemo(() => {
    type Item = { kind: 'race'; race: ScheduledRace } | { kind: 'practice'; practice: Practice };
    const dated: { key: string; heading: string; item: Item }[] = [
      ...races.map((race) => ({
        key: race.key,
        heading: formatDayHeading(race.date),
        item: { kind: 'race' as const, race },
      })),
      ...practices.map((practice) => ({
        key: localDateKey(new Date(practice.starts_at)),
        heading: formatDayHeading(practice.starts_at),
        item: { kind: 'practice' as const, practice },
      })),
    ];
    const order = range === 'upcoming' ? 1 : -1;
    dated.sort((a, b) => (a.key === b.key ? 0 : a.key < b.key ? -order : order));

    const groups = new Map<string, { heading: string; items: Item[] }>();
    for (const entry of dated) {
      const group = groups.get(entry.key) ?? { heading: entry.heading, items: [] };
      group.items.push(entry.item);
      groups.set(entry.key, group);
    }
    return [...groups.entries()].map(([key, group]) => ({
      key,
      heading: group.heading,
      items: [
        ...group.items.filter((item) => item.kind === 'race'),
        ...group.items.filter((item) => item.kind === 'practice'),
      ],
    }));
  }, [practices, races, range]);

  return (
    <Screen title="Schedule" subtitle="Practices, meets, and clinic sessions" onRefresh={load}>
      <SegmentedControl
        options={[
          { value: 'upcoming', label: 'Upcoming' },
          { value: 'past', label: 'Past' },
        ]}
        value={range}
        onChange={setRange}
      />

      {loading ? (
        <LoadingState />
      ) : days.length === 0 ? (
        <EmptyState
          icon="calendar-outline"
          message={
            range === 'upcoming'
              ? 'Nothing scheduled yet. Practices and meets appear here as soon as a coach adds them.'
              : 'No past practices or meets to show.'
          }
        />
      ) : (
        days.map(({ key, heading, items }) => (
          <View key={key} style={styles.group}>
            <Text style={styles.day}>{heading}</Text>
            {items.map((item) => {
              if (item.kind === 'race') {
                const { race } = item;
                const results = raceResults(race.events, race.seconds);
                return (
                  <Card
                    key={`race-${race.athleteId}-${race.workoutId}`}
                    accent="danger"
                    style={styles.raceCard}
                    onPress={() => router.push('/(tabs)/training')}
                  >
                    <View style={styles.raceKicker}>
                      <Ionicons name="flag" size={15} color={c.danger} />
                      <Text style={styles.raceKickerText}>
                        {runnerIds.length > 1 ? `${names[race.athleteId] ?? 'Runner'}’s meet` : 'Meet'}
                      </Text>
                    </View>
                    <Text style={styles.meet}>{race.meet}</Text>
                    {race.events.map((event, index) => (
                      <View key={index} style={styles.raceEvent}>
                        <Text style={styles.raceEventName}>{event.event}</Text>
                        {heatAndHip(event) ? <Text style={styles.raceEventMeta}>{heatAndHip(event)}</Text> : null}
                      </View>
                    ))}
                    {results.length > 0 ? (
                      <Text style={styles.results}>
                        {results.map((result) => `${result.event} ${result.time}`).join(' · ')}
                      </Text>
                    ) : null}
                    <View style={styles.detailRow}>
                      <Ionicons name="barbell-outline" size={15} color={c.textFaint} />
                      <Text style={styles.detail}>
                        {results.length > 0 ? 'Results logged. Tap to see the plan.' : 'On the training plan. Tap to see it.'}
                      </Text>
                    </View>
                  </Card>
                );
              }
              const { practice } = item;
              const status = STATUS[practice.status];
              return (
                <Card
                  key={practice.id}
                  accent={practice.status === 'cancelled' ? 'danger' : undefined}
                >
                  <View style={styles.head}>
                    <Text
                      style={[
                        styles.time,
                        practice.status === 'cancelled' && styles.struck,
                      ]}
                    >
                      {formatTime(practice.starts_at)}
                      {practice.ends_at ? ` – ${formatTime(practice.ends_at)}` : ''}
                    </Text>
                    {status ? <Badge label={status.label} tone={status.tone} /> : null}
                  </View>

                  <MapLink
                    place={practice.location_name}
                    address={practice.map_address}
                    muted={practice.status === 'cancelled'}
                  />

                  {practice.meeting_point ? (
                    <View style={styles.detailRow}>
                      <Ionicons name="navigate-outline" size={15} color={c.textFaint} />
                      <Text style={styles.detail}>Meet at {practice.meeting_point}</Text>
                    </View>
                  ) : null}

                  {practice.notes ? (
                    <View style={styles.detailRow}>
                      <Ionicons name="information-circle-outline" size={15} color={c.textFaint} />
                      <Text style={styles.detail}>{practice.notes}</Text>
                    </View>
                  ) : null}
                </Card>
              );
            })}
          </View>
        ))
      )}
    </Screen>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
  group: { gap: spacing.md, marginTop: spacing.sm },
  day: { ...type.overline, color: c.textFaint },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  time: { ...type.heading, color: c.primary },
  struck: { textDecorationLine: 'line-through', color: c.textFaint },
  detailRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, alignItems: 'flex-start' },
  detail: { ...type.body, color: c.textMuted, flex: 1 },
  // A meet stands out from practices the way a race does on the plan.
  raceCard: { backgroundColor: c.dangerTint, borderWidth: 1, borderColor: c.danger },
  raceKicker: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  raceKickerText: { ...type.overline, color: c.danger },
  meet: { ...type.heading, color: c.text, marginTop: spacing.xs },
  raceEvent: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, flexWrap: 'wrap', marginTop: 2 },
  raceEventName: { ...type.bodyStrong, color: c.text },
  raceEventMeta: { ...type.caption, color: c.textMuted },
  results: { ...type.bodyStrong, color: c.danger, marginTop: spacing.sm },
});
