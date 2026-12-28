import * as Haptics from 'expo-haptics';
import { forwardRef, useEffect, useRef } from 'react';
import { AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useReducedMotion } from '../lib/a11y';
import { radius, shadow, spacing, type, type Palette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/appearance';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'md' | 'lg';

type Props = {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  size?: Size;
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  /**
   * The save worked: the spinner gives way to a tick and `doneLabel` for a
   * moment. Pair with useDoneFlash(), which turns it back off by itself.
   */
  done?: boolean;
  doneLabel?: string;
  disabled?: boolean;
  full?: boolean;
  style?: StyleProp<ViewStyle>;
};

const fills = (c: Palette): Record<Variant, ViewStyle> => ({
  primary: { backgroundColor: c.primarySurface },
  secondary: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  ghost: { backgroundColor: 'transparent' },
  danger: { backgroundColor: c.dangerSurface },
});

const inks = (c: Palette): Record<Variant, string> => ({
  primary: c.textInverse,
  secondary: c.text,
  ghost: c.primary,
  danger: c.textInverse,
});

export const Button = forwardRef<View, Props>(function Button(
  { label, onPress, variant = 'primary', size = 'md', icon, loading, done, doneLabel = 'Saved', disabled, full, style },
  ref
) {
  const c = useTheme();
  const styles = useThemedStyles(makeStyles);
  const calm = useReducedMotion();
  const showDone = Boolean(done && !loading);
  const blocked = Boolean(disabled || loading);
  const ink = inks(c)[variant];

  // The tick lands with a small pop and a success buzz, and screen readers
  // hear that it saved, since the label they were on just changed.
  const pop = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!showDone) return;
    if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    AccessibilityInfo.announceForAccessibility(doneLabel);
    if (calm) return;
    pop.setValue(0);
    Animated.spring(pop, { toValue: 1, speed: 16, bounciness: 12, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [showDone, doneLabel, calm, pop]);

  function handlePress() {
    // A second tap while the tick shows would save the same thing twice.
    if (showDone) return;
    // A short tick on the way out makes the app feel responsive even while the
    // network round-trip is still in flight. Web has no haptics engine.
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPress?.();
  }

  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityState={{ disabled: blocked, busy: loading }}
      accessibilityLabel={showDone ? doneLabel : label}
      onPress={handlePress}
      disabled={blocked}
      style={({ pressed }) => [
        styles.base,
        size === 'lg' && styles.lg,
        fills(c)[variant],
        variant !== 'ghost' && shadow.card,
        full && styles.full,
        pressed && styles.pressed,
        blocked && styles.blocked,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={ink} size="small" />
      ) : showDone ? (
        <Animated.View style={[styles.done, { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }] }]}>
          <Ionicons name="checkmark-circle" size={20} color={ink} />
          <Text style={[styles.label, size === 'lg' && styles.labelLg, { color: ink }]} numberOfLines={1}>
            {doneLabel}
          </Text>
        </Animated.View>
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={18} color={ink} style={styles.icon} /> : null}
          {/* Two lines, not one: at large text sizes a single line truncates
              the label into something nobody can act on. */}
          <Text
            style={[styles.label, size === 'lg' && styles.labelLg, { color: ink }]}
            numberOfLines={2}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
});

const makeStyles = (c: Palette) =>
  StyleSheet.create({
  base: {
    // A minimum, never a fixed height, so the button grows with the text.
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    gap: spacing.sm,
  },
  lg: { minHeight: 54, borderRadius: radius.lg },
  full: { alignSelf: 'stretch' },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  blocked: { opacity: 0.45 },
  icon: { marginRight: -2 },
  done: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { ...type.bodyStrong },
  labelLg: { fontSize: 16 },
});
