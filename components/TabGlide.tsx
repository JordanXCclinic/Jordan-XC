import { useEffect, useRef, useState } from 'react';
import { useSegments } from 'expo-router';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '../lib/a11y';
import { radius, type Palette } from '../lib/theme';
import { useThemedStyles } from '../lib/appearance';

const nativeDriver = Platform.OS !== 'web';
/** Widest the pill gets, so on a tablet it still hugs the icon and label. */
const MAX_PILL = 76;

/**
 * The bottom bar's highlight: a soft pill behind the open tab that glides to
 * the next one tapped. Drawn as the bar's background, so the tabs themselves
 * stay the navigation library's own, links and screen reader labels and all.
 *
 * `tabs` is the route names the bar shows, in order: every tab is one equal
 * share of the bar, so its place in this list is where the pill goes.
 */
export function TabGlide({ tabs }: { tabs: readonly string[] }) {
  const styles = useThemedStyles(makeStyles);
  const calm = useReducedMotion();
  const insets = useSafeAreaInsets();
  const segments = useSegments() as string[];
  const [width, setWidth] = useState(0);

  // "/(tabs)/coach/roster/123" is the Coach tab; "/" is Home.
  const active = tabs.indexOf(segments[1] ?? 'index');
  const side = Math.max(insets.left, insets.right);
  const item = width > 0 ? (width - side * 2) / tabs.length : 0;
  const pill = Math.max(0, Math.min(item - 10, MAX_PILL));

  const x = useRef(new Animated.Value(0)).current;
  const placedFor = useRef('');

  useEffect(() => {
    if (item <= 0 || active < 0) return;
    const to = side + active * item + (item - pill) / 2;
    // First placement, a new width (the phone turned) or reduced motion: put
    // it there. Only moving to another tab glides.
    const layout = `${item}:${side}`;
    if (placedFor.current !== layout || calm) {
      x.setValue(to);
      placedFor.current = layout;
      return;
    }
    Animated.spring(x, { toValue: to, speed: 16, bounciness: 0, overshootClamping: true, useNativeDriver: nativeDriver }).start();
  }, [active, item, pill, side, calm, x]);

  return (
    <View style={StyleSheet.absoluteFill} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {item > 0 && active >= 0 ? (
        <Animated.View style={[styles.pill, { width: pill, transform: [{ translateX: x }] }]} />
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    // Behind the icon and label, which sit 5pt in from the top of the bar.
    pill: {
      position: 'absolute',
      left: 0,
      top: 3,
      height: 48,
      borderRadius: radius.lg,
      backgroundColor: c.primaryTint,
    },
  });
