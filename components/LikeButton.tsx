import { useRef } from 'react';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from '../lib/a11y';
import { radius, spacing, type, type Palette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/appearance';

const nativeDriver = Platform.OS !== 'web';

type Props = {
  liked: boolean;
  onPress: () => void;
  accessibilityLabel: string;
};

/**
 * A coach's thumbs-up on a run. Giving one pops the thumb with a ring bursting
 * out behind it and a firm tap on the phone; taking one back is quiet.
 */
export function LikeButton({ liked, onPress, accessibilityLabel }: Props) {
  const c = useTheme();
  const styles = useThemedStyles(makeStyles);
  const calm = useReducedMotion();
  // 0 is at rest; one like runs it to 1 and the keyframes below play along it.
  const pop = useRef(new Animated.Value(1)).current;

  function press() {
    if (!liked) {
      if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      if (!calm) {
        pop.setValue(0);
        Animated.timing(pop, {
          toValue: 1,
          duration: 560,
          easing: Easing.out(Easing.quad),
          useNativeDriver: nativeDriver,
        }).start();
      }
    }
    onPress();
  }

  const scale = pop.interpolate({ inputRange: [0, 0.28, 0.55, 0.78, 1], outputRange: [1, 1.55, 0.88, 1.06, 1] });
  const rotate = pop.interpolate({ inputRange: [0, 0.28, 0.6, 1], outputRange: ['0deg', '-20deg', '6deg', '0deg'] });
  const ringScale = pop.interpolate({ inputRange: [0, 1], outputRange: [0.3, 2.4] });
  const ringOpacity = pop.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 0.75, 0] });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: liked }}
      accessibilityLabel={accessibilityLabel}
      hitSlop={6}
      onPress={press}
      style={({ pressed }) => [styles.like, liked && styles.likeOn, pressed && styles.pressed]}
    >
      <View style={styles.icon}>
        <Animated.View
          pointerEvents="none"
          style={[styles.ring, { opacity: ringOpacity, transform: [{ scale: ringScale }] }]}
        />
        <Animated.View style={{ transform: [{ scale }, { rotate }] }}>
          <Ionicons name={liked ? 'thumbs-up' : 'thumbs-up-outline'} size={17} color={liked ? c.textInverse : c.primary} />
        </Animated.View>
      </View>
      <Text style={[styles.likeText, liked && styles.likeTextOn]}>{liked ? 'Liked' : 'Like'}</Text>
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    like: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      minHeight: 36,
      borderRadius: radius.pill,
      borderWidth: 1.5,
      borderColor: c.primary,
    },
    likeOn: { backgroundColor: c.primary },
    pressed: { opacity: 0.7 },
    icon: { width: 17, height: 17, alignItems: 'center', justifyContent: 'center' },
    ring: {
      position: 'absolute',
      width: 17,
      height: 17,
      borderRadius: radius.pill,
      borderWidth: 2,
      borderColor: c.accent,
    },
    likeText: { ...type.label, color: c.primary },
    likeTextOn: { color: c.textInverse },
  });
