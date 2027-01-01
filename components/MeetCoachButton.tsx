import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../lib/appearance';
import { radius, shadow, spacing, type, type Palette } from '../lib/theme';
import type { MeetingStatus } from '../lib/useMeetingHint';

/**
 * The whole width of the screen, so nobody scrolls past it. With open times and
 * nothing booked, the count sits in a red badge; with a booking, the line under
 * the label is the booking itself.
 */
export function MeetCoachButton({ status }: { status: MeetingStatus | null }) {

  const c = useTheme();

  const styles = useThemedStyles(makeStyles);

  const openCount = status && !status.next ? status.openCount : 0;
  const line = !status
    ? 'Book a one-on-one time'
    : status.next
      ? status.hint
      : openCount > 0
        ? 'Tap to book a time'
        : 'No open times yet. Ask for one';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={status ? `Meet with Coach, ${status.hint}` : 'Meet with Coach'}
      onPress={() => router.push('/meetings')}
      style={({ pressed }) => [styles.meet, openCount > 0 && styles.meetOpen, pressed && styles.meetPressed]}
    >
      <View style={styles.meetIcon}>
        <Ionicons name="chatbubbles" size={22} color={c.primary} />
      </View>
      <View style={styles.meetText}>
        <Text style={styles.meetLabel}>Meet with Coach</Text>
        <Text style={status?.next ? styles.meetBooked : styles.meetLine} numberOfLines={1}>
          {line}
        </Text>
      </View>
      {openCount > 0 ? (
        <View style={styles.meetBadge}>
          <Text style={styles.meetCount}>{openCount}</Text>
          <Text style={styles.meetCountLabel}>{openCount === 1 ? 'OPEN\nTIME' : 'OPEN\nTIMES'}</Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={18} color={c.textFaint} />
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
  meet: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    paddingVertical: spacing.lg,
    paddingLeft: spacing.lg,
    paddingRight: spacing.md,
    ...shadow.card,
  },
  // Open times to take: the border picks up the badge's red so the whole row
  // reads as something waiting.
  meetOpen: { borderColor: c.accent, borderWidth: 1.5 },
  meetPressed: { opacity: 0.85 },
  meetIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: c.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meetText: { flex: 1, gap: 2, marginLeft: spacing.xs },
  meetLabel: { ...type.heading, color: c.text },
  meetLine: { ...type.caption, color: c.textMuted },
  meetBooked: { ...type.bodyStrong, color: c.primary },
  meetBadge: {
    alignItems: 'center',
    minWidth: 52,
    backgroundColor: c.accentSurface,
    borderRadius: radius.md,
    paddingHorizontal: 6,
    paddingVertical: spacing.xs,
  },
  meetCount: { ...type.title, color: c.textInverse },
  meetCountLabel: {
    ...type.overline,
    fontSize: 9,
    lineHeight: 11,
    letterSpacing: 0.6,
    color: c.textInverse,
    textAlign: 'center',
  },
});
