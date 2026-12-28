import { useCallback, useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Badge } from '../../components/Badge';
import { Card } from '../../components/Card';
import { LinkedText } from '../../components/LinkedText';
import { Logo } from '../../components/Logo';
import { PlanSearch } from '../../components/PlanSearch';
import { Stripes } from '../../components/Stripes';
import { EmptyState, Screen, SectionHeader } from '../../components/Screen';
import { SegmentedControl } from '../../components/SegmentedControl';
import { useAthlete } from '../../lib/athlete';
import { useAuth } from '../../lib/auth';
import { firstName,
  formatDayHeading,
  formatMileRange,
  formatRelative,
  formatTime,
} from '../../lib/format';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { planPositionToday } from '../../lib/training';
import { heatAndHip } from '../../lib/race';
import { meetingUnderway, nextMeeting } from '../../lib/meetings';
import { fetchShared, type MeetingAttachment } from '../../lib/meetingFiles';
import { useMeetingHint } from '../../lib/useMeetingHint';
import { SharedList } from '../../components/SharedItems';
import { openDirections } from '../../lib/maps';
import { ANNOUNCEMENT_COLUMNS,
  MEETING_SLOT_COLUMNS,
  PRACTICE_COLUMNS,
  WORKOUT_COLUMNS,
  isAthlete,
  isCoach,
  type Announcement,
  type MeetingSlot,
  type Practice,
  type Workout,
} from '../../lib/types';
import { radius, shadow, spacing, type, type Palette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/appearance';

export default function Home() {

  const c = useTheme();

  const styles = useThemedStyles(makeStyles);

  const { profile, role } = useAuth();
  const { athletes, activeAthleteId, setActiveAthleteId } = useAthlete();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [practice, setPractice] = useState<Practice | null>(null);
  const [workout, setWorkout] = useState<Workout | null>(null);
  const [paceGroup, setPaceGroup] = useState<number | null>(null);
  const [call, setCall] = useState<MeetingSlot | null>(null);
  /** Links and PDFs the coach shared with that call. */
  const [callShared, setCallShared] = useState<MeetingAttachment[]>([]);
  const scrollRef = useRef<ScrollView>(null);
  const [hintKey, setHintKey] = useState(0);
  const meetingHint = useMeetingHint(activeAthleteId, hintKey);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) return;

    const [{ data: news }, { data: practices }] = await Promise.all([
      supabase
        .from('announcements')
        .select(ANNOUNCEMENT_COLUMNS)
        .not('published_at', 'is', null)
        // Pinned first, then newest. The pin is for the thing that must not
        // scroll away — a time change, a meet location.
        .order('pinned', { ascending: false })
        .order('published_at', { ascending: false })
        .limit(20),
      supabase
        .from('practices')
        .select(PRACTICE_COLUMNS)
        .gte('starts_at', new Date().toISOString())
        .neq('status', 'cancelled')
        .order('starts_at', { ascending: true })
        .limit(1),
    ]);

    setAnnouncements((news as Announcement[] | null) ?? []);
    setPractice(((practices as Practice[] | null) ?? [])[0] ?? null);

    if (!activeAthleteId) {
      setWorkout(null);
      setCall(null);
      return;
    }

    const [{ data: assignment }, { data: meetings }] = await Promise.all([
      // Today's session comes from wherever the athlete is in their plan, which
      // depends on when the plan starts as well as on the calendar date.
      supabase
        .from('plan_assignments')
        .select('plan_id, starts_on, pace_group')
        .eq('athlete_id', activeAthleteId)
        .order('starts_on', { ascending: false })
        .limit(1)
        .maybeSingle(),
      // Their next call with the coach: one the family booked, or one the coach
      // set up with them by text (0034). From a few hours back, so a call that
      // is under way still shows.
      supabase
        .from('meeting_slots')
        .select(MEETING_SLOT_COLUMNS)
        .eq('booked_for', activeAthleteId)
        .is('done_at', null)
        .gte('starts_at', new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString())
        .order('starts_at', { ascending: true })
        .limit(5),
    ]);

    const next = nextMeeting((meetings as MeetingSlot[] | null) ?? []);
    setCall(next);
    setCallShared(next ? ((await fetchShared([next.id]))[next.id] ?? []) : []);

    const assigned = assignment as
      | { plan_id: string; starts_on: string; pace_group: number | null }
      | null;
    setPaceGroup(assigned?.pace_group ?? null);
    if (!assigned) {
      setWorkout(null);
      return;
    }

    // A plan that has not started has no workout today, however its first week
    // happens to line up with this one.
    const position = planPositionToday(assigned.starts_on);
    if (!position) {
      setWorkout(null);
      return;
    }

    const { data: today } = await supabase
      .from('workouts')
      .select(WORKOUT_COLUMNS)
      .eq('plan_id', assigned.plan_id)
      .eq('week_number', position.week)
      .eq('day_of_week', position.day)
      .maybeSingle();

    setWorkout((today as Workout | null) ?? null);
  }, [activeAthleteId]);

  useEffect(() => {
    void load();
  }, [load]);

  const greeting = firstName(profile?.full_name) ? `Hey, ${firstName(profile?.full_name)}` : 'Welcome';
  const viewingOwn = isAthlete(role);

  return (
    <Screen
      title={greeting}
      subtitle={
        isCoach(role)
          ? 'Clinic at a glance'
          : viewingOwn
            ? 'Here is what is next'
            : 'Here is what is next for your athlete'
      }
      onRefresh={async () => {
        setHintKey((key) => key + 1);
        await load();
      }}
      headerRight={<Logo size={46} />}
      scrollRef={scrollRef}
      avoidKeyboard={isCoach(role)}
    >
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

      {call ? <CallCard slot={call} shared={callShared} /> : null}

      <NextPractice practice={practice} />

      {workout ? (
        <Card
          accent={workout.race ? 'danger' : 'primary'}
          style={workout.race ? styles.raceCard : undefined}
          onPress={() => router.push('/(tabs)/training')}
        >
          {workout.race ? (
            <View style={styles.raceKicker}>
              <Ionicons name="flag" size={14} color={c.danger} />
              <Text style={[styles.kicker, styles.raceKickerText]}>Race day</Text>
            </View>
          ) : (
            <Text style={styles.kicker}>{workout.rest ? 'Today' : 'Today\u2019s workout'}</Text>
          )}
          <Text style={styles.workoutTitle}>{workout.race ? (workout.meet ?? workout.title) : workout.title}</Text>
          {workout.race && workout.race_events ? (
            <View style={styles.raceEvents}>
              {workout.race_events.map((event, index) => (
                <Text key={index} style={styles.raceEvent}>
                  {event.event}
                  {heatAndHip(event) ? <Text style={styles.raceEventMeta}>{`  ${heatAndHip(event)}`}</Text> : null}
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
            {paceGroup ? <Badge label={`Pace group ${paceGroup}`} /> : null}
          </View>
          {workout.description ? (
            <Text style={styles.workoutBody} numberOfLines={3}>
              {workout.description}
            </Text>
          ) : null}
        </Card>
      ) : null}

      <View style={styles.quickRow}>
        <QuickAction
          icon="chatbubbles"
          label="Meet with Coach"
          hint={meetingHint}
          onPress={() => router.push('/meetings')}
        />
        <QuickAction icon="images" label="Clinic photos" onPress={() => router.push('/photos')} />
      </View>

      <SectionHeader title="Announcements" />

      {announcements.length === 0 ? (
        <EmptyState
          icon="megaphone-outline"
          message="No announcements yet. Practice changes and clinic news land here first."
        />
      ) : (
        announcements.map((item) => (
          <Card key={item.id} accent={item.pinned ? 'danger' : undefined}>
            {item.pinned ? (
              <View style={styles.pinRow}>
                <Ionicons name="pin" size={13} color={c.accent} />
                <Text style={styles.pinLabel}>Pinned</Text>
              </View>
            ) : null}
            <View style={styles.announcementHead}>
              <Text style={styles.announcementTitle}>{item.title}</Text>
              <Text style={styles.announcementWhen}>
                {formatRelative(item.published_at ?? item.created_at)}
              </Text>
            </View>
            <LinkedText text={item.body} style={styles.announcementBody} />
          </Card>
        ))
      )}

      {isCoach(role) ? (
        <>
          <SectionHeader title="Training plans" />
          <PlanSearch scrollRef={scrollRef} />
        </>
      ) : null}
    </Screen>
  );
}

function NextPractice({ practice }: { practice: Practice | null }) {

  const c = useTheme();

  const styles = useThemedStyles(makeStyles);

  if (!practice) {
    return (
      <EmptyState
        icon="calendar-outline"
        message="Nothing on the schedule yet. Practices show up here as soon as a coach posts them."
      />
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/(tabs)/schedule')}
      style={({ pressed }) => [styles.hero, pressed && styles.heroPressed]}
    >
      {/* Speed stripes across the corner, clipped to the card's own curve. The
          clip is a layer of its own rather than overflow on the card, which on
          iOS would switch the card's shadow off. */}
      <View pointerEvents="none" style={styles.heroStripesClip}>
        <Stripes
          colors={[c.accent, c.accent]}
          width={14}
          height={260}
          gap={9}
          style={styles.heroStripes}
        />
        <Stripes
          colors={[c.textOnPrimary, c.textOnPrimary]}
          width={14}
          height={260}
          gap={9}
          style={[styles.heroStripes, styles.heroStripesFaint]}
        />
      </View>
      <View style={styles.heroTop}>
        <Text style={styles.heroKicker}>Next practice</Text>
        <Text style={styles.heroRelative}>{formatRelative(practice.starts_at)}</Text>
      </View>
      <Text style={styles.heroDay}>{formatDayHeading(practice.starts_at)}</Text>
      <Text style={styles.heroTime}>{formatTime(practice.starts_at)}</Text>
      <View style={styles.heroFoot}>
        <Ionicons name="location" size={15} color={c.textOnPrimary} />
        <Text style={styles.heroLocation} numberOfLines={1}>
          {practice.location_name}
        </Text>
        {/* Its own button inside the card: the card opens the schedule, this
            opens maps, so a family on the way out the door is one tap away. */}
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Directions to ${practice.location_name}`}
          hitSlop={8}
          onPress={() => void openDirections(practice.location_name, practice.map_address)}
          style={({ pressed }) => [styles.heroMap, pressed && styles.heroMapPressed]}
        >
          <Ionicons name="navigate" size={13} color={c.primarySurface} />
          <Text style={styles.heroMapText}>Directions</Text>
        </Pressable>
      </View>
      {practice.status === 'moved' ? (
        <View style={styles.heroFlag}>
          <Text style={styles.heroFlagText}>TIME OR PLACE CHANGED</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function CallCard({ slot, shared }: { slot: MeetingSlot; shared: MeetingAttachment[] }) {

  const c = useTheme();

  const styles = useThemedStyles(makeStyles);

  const now = meetingUnderway(slot);
  const icon = slot.mode === 'phone' ? 'call' : slot.mode === 'video' ? 'videocam' : 'people';
  const kicker =
    slot.mode === 'phone' ? 'Call with Coach' : slot.mode === 'video' ? 'Video call with Coach' : 'Meeting with Coach';

  return (
    <Card accent="primary" onPress={() => router.push('/meetings')}>
      <View style={styles.callTop}>
        <View style={styles.callIcon}>
          <Ionicons name={icon} size={18} color={c.primary} />
        </View>
        <Text style={styles.callKicker}>{kicker}</Text>
        <Badge label={now ? 'Now' : formatRelative(slot.starts_at)} tone={now ? 'success' : 'primary'} />
      </View>
      <Text style={styles.callDay}>{formatDayHeading(slot.starts_at)}</Text>
      <Text style={styles.callTime}>
        {formatTime(slot.starts_at)}
        <Text style={styles.callLength}> · {slot.duration_minutes} min</Text>
      </Text>
      {slot.location ? <Text style={styles.callWhere}>{slot.location}</Text> : null}
      {slot.notes ? <Text style={styles.workoutBody}>{slot.notes}</Text> : null}
      {slot.topic ? <Text style={styles.callTopic}>&ldquo;{slot.topic}&rdquo;</Text> : null}
      <SharedList items={shared} />
    </Card>
  );
}

function QuickAction({
  icon,
  label,
  hint,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  /** A short second line, such as "3 open times". */
  hint?: string | null;
  onPress: () => void;
}) {

  const c = useTheme();

  const styles = useThemedStyles(makeStyles);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ? `${label}, ${hint}` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.quick, pressed && styles.quickPressed]}
    >
      <View style={styles.quickIcon}>
        <Ionicons name={icon} size={20} color={c.primary} />
      </View>
      <View style={styles.quickText}>
        <Text style={styles.quickLabel}>{label}</Text>
        {hint ? (
          <Text style={styles.quickHint} numberOfLines={1}>
            {hint}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
  hero: {
    backgroundColor: c.primarySurface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    gap: spacing.xs,
    ...shadow.raised,
  },
  heroPressed: { opacity: 0.94 },
  heroStripesClip: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: radius.xl,
    overflow: 'hidden',
  },
  heroStripes: { position: 'absolute', right: 34, bottom: -70 },
  heroStripesFaint: { right: -12, opacity: 0.18 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroKicker: { ...type.overline, color: c.textOnPrimary },
  heroRelative: {
    ...type.caption,
    color: c.textOnPrimary,
    // A patch of the card's own navy behind the text. The speed stripes cross
    // this corner, and without it they ran straight through "in 6d"; with it
    // they pass behind the label instead.
    backgroundColor: c.primarySurface,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  heroDay: { ...type.title, color: c.textInverse, marginTop: spacing.sm },
  heroTime: { ...type.display, color: c.textInverse, fontSize: 34 },
  heroFoot: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.sm },
  heroLocation: { ...type.body, color: c.textOnPrimary, flex: 1 },
  heroMap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: c.textInverse,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  heroMapPressed: { opacity: 0.8 },
  // On the white pill, so the navy that sits on white in both themes.
  heroMapText: { ...type.label, color: c.primarySurface },
  heroFlag: {
    alignSelf: 'flex-start',
    marginTop: spacing.sm,
    backgroundColor: c.accent,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  heroFlagText: { ...type.caption, color: c.textInverse, fontWeight: '700', letterSpacing: 0.5 },
  kicker: { ...type.overline, color: c.primary },
  callTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  callIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: c.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callKicker: { ...type.overline, color: c.primary, flex: 1 },
  callDay: { ...type.heading, color: c.text, marginTop: spacing.md },
  callTime: { ...type.title, color: c.primary, marginTop: 2 },
  callLength: { ...type.body, color: c.textMuted },
  callWhere: { ...type.caption, color: c.textMuted, marginTop: spacing.xs },
  callTopic: { ...type.body, color: c.textMuted, fontStyle: 'italic', marginTop: spacing.sm },
  workoutTitle: { ...type.heading, color: c.text, marginTop: spacing.xs },
  raceCard: { backgroundColor: c.dangerTint, borderWidth: 1, borderColor: c.danger },
  raceKicker: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  raceKickerText: { color: c.danger },
  raceEvents: { gap: 2, marginTop: spacing.xs },
  raceEvent: { ...type.bodyStrong, color: c.text },
  raceEventMeta: { ...type.caption, color: c.textMuted, fontWeight: '400' },
  metaRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, flexWrap: 'wrap' },
  workoutBody: { ...type.body, color: c.textMuted, marginTop: spacing.sm },
  quickRow: { flexDirection: 'row', gap: spacing.md },
  quick: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
  },
  quickPressed: { opacity: 0.85 },
  quickIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: c.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickText: { alignItems: 'center', gap: 2 },
  quickLabel: { ...type.label, color: c.text, textAlign: 'center' },
  quickHint: { ...type.caption, color: c.primary, textAlign: 'center' },
  pinRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: spacing.sm },
  pinLabel: { ...type.overline, color: c.accent },
  announcementHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  announcementTitle: { ...type.heading, color: c.text, flex: 1 },
  announcementWhen: { ...type.caption, color: c.textFaint },
  announcementBody: { ...type.body, color: c.textMuted, marginTop: spacing.sm },
});
