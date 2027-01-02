import { useCallback, useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Logo } from '../../../components/Logo';
import { EmptyState, Screen, SectionHeader } from '../../../components/Screen';
import { useAuth } from '../../../lib/auth';
import { firstName, isSameDay, localDateKey } from '../../../lib/format';
import type { RaceDay } from '../../../lib/race';
import { fetchUpcomingRaces } from '../../../lib/raceSchedule';
import { isSupabaseConfigured, supabase } from '../../../lib/supabase';
import { isCoach } from '../../../lib/types';
import { radius, shadow, spacing, type, type Palette } from '../../../lib/theme';
import { useTheme, useThemedStyles } from '../../../lib/appearance';

type Counts = {
  athletes: number;
  outstandingCodes: number;
  upcomingPractices: number;
  bookedMeetings: number;
  drafts: number;
  runsToday: number;
};

const ZERO: Counts = {
  athletes: 0,
  outstandingCodes: 0,
  upcomingPractices: 0,
  bookedMeetings: 0,
  drafts: 0,
  runsToday: 0,
};

const TOOLS = [
  {
    href: '/(tabs)/coach/announcements',
    icon: 'megaphone' as const,
    title: 'Announcements',
    subtitle: 'Practice changes and clinic news',
  },
  {
    href: '/(tabs)/coach/practices',
    icon: 'calendar' as const,
    title: 'Schedule',
    subtitle: 'Post and change practices',
  },
  {
    href: '/(tabs)/coach/plans',
    icon: 'barbell' as const,
    title: 'Training plans',
    subtitle: 'Write workouts and assign them',
  },
  {
    href: '/(tabs)/coach/roster',
    icon: 'people' as const,
    title: 'Roster',
    subtitle: 'Athletes, profiles, contacts',
  },
  {
    href: '/(tabs)/coach/meetings',
    icon: 'chatbubbles' as const,
    title: 'Meetings',
    subtitle: 'Calls you set up, and open times',
  },
  {
    href: '/(tabs)/coach/posts',
    icon: 'book' as const,
    title: 'Learn',
    subtitle: 'Educational sessions and videos',
  },
  {
    href: '/photos',
    icon: 'images' as const,
    title: 'Photos',
    subtitle: 'Post pictures from practice',
  },
  {
    href: '/(tabs)/coach/codes',
    icon: 'key' as const,
    title: 'Clinic codes',
    subtitle: 'Codes for families and coaches',
  },
];

/** "Next: Sat, Dec 5 · Birmingham Indoor Opener", for the Upcoming races card. The
 *  date leads, so a long meet name is what gets cut off on a narrow phone. */
function raceSummary(days: RaceDay[]): string {
  const next = days[0];
  if (!next) return 'No races on any plan yet';
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const when = isSameDay(next.date, today)
    ? 'today'
    : isSameDay(next.date, tomorrow)
      ? 'tomorrow'
      : next.date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const names = next.meets.map((meet) => meet.meet).join(', ');
  return `Next: ${when.charAt(0).toUpperCase()}${when.slice(1)} · ${names}`;
}

export default function CoachHome() {

  const c = useTheme();

  const styles = useThemedStyles(makeStyles);

  const { profile, role } = useAuth();
  const [counts, setCounts] = useState<Counts>(ZERO);
  /** Races still to come on any plan, soonest first. */
  const [races, setRaces] = useState<RaceDay[]>([]);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured || !isCoach(role)) return;

    const now = new Date().toISOString();
    // head:true asks Postgres for the count without shipping any rows back.
    const count = { count: 'exact' as const, head: true };

    const [athletes, codes, practices, meetings, drafts, runs, upcoming] = await Promise.all([
      supabase.from('profiles').select('id', count).in('role', ['athlete', 'private_client']),
      supabase.from('invite_codes').select('id', count).is('redeemed_at', null),
      supabase.from('practices').select('id', count).gte('starts_at', now).neq('status', 'cancelled'),
      supabase
        .from('meeting_slots')
        .select('id', count)
        .gte('starts_at', now)
        .not('booked_for', 'is', null)
        .is('done_at', null),
      supabase.from('announcements').select('id', count).is('published_at', null),
      supabase.from('workout_logs').select('id', count).eq('logged_on', localDateKey(new Date())),
      fetchUpcomingRaces(),
    ]);
    setRaces(upcoming.days);

    setCounts({
      athletes: athletes.count ?? 0,
      outstandingCodes: codes.count ?? 0,
      upcomingPractices: practices.count ?? 0,
      bookedMeetings: meetings.count ?? 0,
      drafts: drafts.count ?? 0,
      runsToday: runs.count ?? 0,
    });
  }, [role]);

  useEffect(() => {
    void load();
  }, [load]);

  // Hiding the tab is convenience; this check is what keeps the screen closed.
  if (!isCoach(role)) {
    return (
      <Screen title="Coach">
        <EmptyState icon="lock-closed-outline" message="Coach tools are for clinic staff only." />
      </Screen>
    );
  }

  return (
    <Screen
      title={`Coach ${firstName(profile?.full_name)}`.trim()}
      subtitle="Everything the clinic runs on"
      onRefresh={load}
      headerRight={<Logo size={46} />}
    >
      <View style={styles.stats}>
        <Stat label="Athletes" value={counts.athletes} />
        <Stat label="Upcoming" value={counts.upcomingPractices} />
        <Stat label="Meetings" value={counts.bookedMeetings} />
      </View>

      {counts.drafts > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/(tabs)/coach/announcements')}
          style={({ pressed }) => [styles.alert, pressed && styles.pressed]}
        >
          <Ionicons name="document-text-outline" size={18} color={c.warning} />
          <Text style={styles.alertText}>
            {counts.drafts} unpublished {counts.drafts === 1 ? 'announcement' : 'announcements'} — nobody
            can see {counts.drafts === 1 ? 'it' : 'them'} yet.
          </Text>
        </Pressable>
      ) : null}

      {/* The day's runs, a tap from the top of the page: the thing a coach
          checks most, so it is not one tile among eight. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Today's activities, ${counts.runsToday} ${counts.runsToday === 1 ? 'run' : 'runs'} logged`}
        onPress={() => router.push('/(tabs)/coach/activity')}
        style={({ pressed }) => [styles.feed, pressed && styles.pressed]}
      >
        <View style={styles.feedIcon}>
          <Ionicons name="pulse" size={22} color={c.textInverse} />
        </View>
        <View style={styles.feedText}>
          <Text style={styles.feedTitle}>Today&rsquo;s activities</Text>
          <Text style={styles.feedSubtitle}>
            {counts.runsToday === 0
              ? 'No runs logged yet today'
              : `${counts.runsToday} ${counts.runsToday === 1 ? 'run' : 'runs'} logged today`}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={c.textFaint} />
      </Pressable>

      {/* Every race on every plan in one list, rather than scrolling plans. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Upcoming races. ${raceSummary(races)}`}
        onPress={() => router.push('/(tabs)/coach/races')}
        style={({ pressed }) => [styles.feed, pressed && styles.pressed]}
      >
        <View style={[styles.feedIcon, styles.raceIcon]}>
          <Ionicons name="flag" size={22} color={c.textInverse} />
        </View>
        <View style={styles.feedText}>
          <Text style={styles.feedTitle}>Upcoming races</Text>
          <Text style={styles.feedSubtitle} numberOfLines={1}>
            {raceSummary(races)}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={c.textFaint} />
      </Pressable>

      <SectionHeader title="Tools" />

      <View style={styles.grid}>
        {TOOLS.map((tool) => (
          <Pressable
            key={tool.href}
            accessibilityRole="button"
            accessibilityLabel={tool.title}
            onPress={() => router.push(tool.href as never)}
            style={({ pressed }) => [styles.tool, pressed && styles.pressed]}
          >
            <View style={styles.toolTop}>
              <View style={styles.toolIcon}>
                <Ionicons name={tool.icon} size={20} color={c.primary} />
              </View>
              {/* These tiles are buttons. Without the chevron they read as
                  status cards, which is exactly how they were being read. */}
              <Ionicons name="chevron-forward" size={18} color={c.textFaint} />
            </View>
            <Text style={styles.toolTitle}>{tool.title}</Text>
            <Text style={styles.toolSubtitle}>{tool.subtitle}</Text>
            {tool.href === '/(tabs)/coach/codes' && counts.outstandingCodes > 0 ? (
              <Text style={styles.toolMeta}>{counts.outstandingCodes} unused</Text>
            ) : null}
          </Pressable>
        ))}
      </View>

      {/* Last on the page, full width: a quick buzz to phones that is not
          an announcement and never shows in the app. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Send a reminder"
        onPress={() => router.push('/(tabs)/coach/reminders')}
        style={({ pressed }) => [styles.feed, styles.remind, pressed && styles.pressed]}
      >
        <View style={styles.feedIcon}>
          <Ionicons name="paper-plane" size={20} color={c.textInverse} />
        </View>
        <View style={styles.feedText}>
          <Text style={styles.feedTitle}>Send a reminder</Text>
          <Text style={styles.feedSubtitle}>A quick notification to phones. You choose who gets it.</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={c.textFaint} />
      </Pressable>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: number }) {

  const c = useTheme();

  const styles = useThemedStyles(makeStyles);

  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
  stats: { flexDirection: 'row', gap: spacing.md },
  stat: {
    flex: 1,
    backgroundColor: c.primarySurface,
    borderRadius: radius.lg,
    paddingVertical: spacing.lg,
    alignItems: 'center',
    gap: 2,
    ...shadow.card,
  },
  statValue: { ...type.display, color: c.textInverse, fontSize: 26 },
  statLabel: { ...type.caption, color: c.textOnPrimary },
  alert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: c.warningTint,
    borderRadius: radius.md,
    padding: spacing.lg,
  },
  alertText: { ...type.caption, color: c.warning, flex: 1, lineHeight: 18 },
  pressed: { opacity: 0.85 },
  feed: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: c.background,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    padding: spacing.lg,
    ...shadow.card,
  },
  feedIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedText: { flex: 1, minWidth: 0 },
  feedTitle: { ...type.bodyStrong, color: c.text },
  feedSubtitle: { ...type.caption, color: c.textMuted, marginTop: 2 },
  raceIcon: { backgroundColor: c.dangerSurface },
  remind: { marginTop: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  tool: {
    flexGrow: 1,
    flexBasis: '46%',
    backgroundColor: c.background,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    padding: spacing.lg,
    gap: spacing.xs,
    ...shadow.card,
  },
  toolTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  toolIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: c.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolTitle: { ...type.bodyStrong, color: c.text },
  toolSubtitle: { ...type.caption, color: c.textMuted, lineHeight: 16 },
  toolMeta: { ...type.caption, color: c.accent, fontWeight: '700', marginTop: spacing.xs },
});
