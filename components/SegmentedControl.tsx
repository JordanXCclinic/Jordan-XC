import { useEffect, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from '../lib/a11y';
import { radius, spacing, type, type Palette } from '../lib/theme';
import { useThemedStyles } from '../lib/appearance';

type Props<T extends string> = {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
};

const PAD = 3;
const GAP = 3;
const nativeDriver = Platform.OS !== 'web';

/**
 * Top-level view switch — parents picking an athlete, coaches picking a week.
 * The highlight glides to the option tapped rather than jumping there.
 */
export function SegmentedControl<T extends string>({ options, value, onChange }: Props<T>) {
  const styles = useThemedStyles(makeStyles);
  const calm = useReducedMotion();
  const [width, setWidth] = useState(0);

  const index = options.findIndex((option) => option.value === value);
  const segment = width > 0 ? (width - PAD * 2 - GAP * (options.length - 1)) / options.length : 0;

  const x = useRef(new Animated.Value(0)).current;
  const placedAt = useRef(0);

  useEffect(() => {
    if (segment <= 0 || index < 0) return;
    const to = index * (segment + GAP);
    // The first placement, a new width (the phone turned), or reduced motion:
    // put it there. Only a change of option glides.
    if (placedAt.current !== segment || calm) {
      x.setValue(to);
      placedAt.current = segment;
      return;
    }
    Animated.spring(x, { toValue: to, speed: 16, bounciness: 0, overshootClamping: true, useNativeDriver: nativeDriver }).start();
  }, [index, segment, calm, x]);

  const measured = segment > 0;

  return (
    <View
      style={styles.track}
      accessibilityRole="tablist"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {measured && index >= 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.pill, { width: segment, transform: [{ translateX: x }] }]}
        />
      ) : null}
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => {
              if (selected) return;
              if (Platform.OS !== 'web') void Haptics.selectionAsync();
              onChange(option.value);
            }}
            // Until the track has been measured there is nothing to slide, so
            // the chosen option carries its own highlight for that first frame.
            style={[styles.segment, selected && !measured && styles.segmentSelected]}
          >
            <Text style={[styles.text, selected && styles.textSelected]} numberOfLines={1}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
  track: {
    flexDirection: 'row',
    backgroundColor: c.surfaceSunken,
    borderRadius: radius.md,
    padding: PAD,
    gap: GAP,
  },
  pill: {
    position: 'absolute',
    top: PAD,
    bottom: PAD,
    left: PAD,
    borderRadius: radius.sm,
    backgroundColor: c.background,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    minHeight: 36,
  },
  segmentSelected: { backgroundColor: c.background },
  text: { ...type.label, color: c.textMuted },
  textSelected: { color: c.primary },
});
