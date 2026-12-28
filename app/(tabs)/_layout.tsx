import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Redirect, Tabs } from 'expo-router';
import { Platform, StyleSheet, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullScreenLoader } from '../../components/Screen';
import { TabGlide } from '../../components/TabGlide';
import { useAuth } from '../../lib/auth';
import { useAutoNotifications } from '../../lib/useAutoNotifications';
import { isAthlete, isCoach } from '../../lib/types';
import { shadow, type, type Palette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/appearance';

// The navigation library draws the bar 49pt tall, sized for its own 10pt
// labels. Each tab holds 5pt of padding, a 28pt icon box, a 14pt label and 5pt
// more padding — 52pt — so the bottom of the label was cut off on every phone,
// by an amount that varied with each browser's font metrics. That is why it
// looked fine in a desktop browser and not on an iPhone. 60 leaves room.
//
// A numeric height is used as given, with no inset added, so the home
// indicator's inset has to be added here or the bar sits under it.
const TAB_BAR_HEIGHT = 60;

const icon =
  (name: keyof typeof Ionicons.glyphMap) =>
  ({ color, size }: { color: ColorValue; size: number }) => (
    <Ionicons name={name} color={color} size={size} />
  );

// This layout owns the auth gate. A separate index route would collide with
// (tabs)/index at "/" and swallow every other tab.
export default function TabsLayout() {
  const c = useTheme();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();

  const { session, profile, role, loading, profileLoaded, onboarded } = useAuth();
  useAutoNotifications();

  if (loading || (session && !profileLoaded)) return <FullScreenLoader />;

  if (!session) return <Redirect href="/sign-in" />;
  if (!profile) return <Redirect href="/onboarding" />;
  if (!onboarded) return <Redirect href="/profile-setup" />;

  const staff = isCoach(role);
  // The tabs the bar shows, in its order, for the pill behind the open one.
  const shown = staff
    ? (['index', 'schedule', 'learn', 'coach', 'profile'] as const)
    : (['index', 'schedule', 'training', 'learn', 'profile'] as const);

  return (
    <Tabs
      // The same light tick as the switches inside the screens.
      screenListeners={{
        tabPress: () => {
          if (Platform.OS !== 'web') void Haptics.selectionAsync();
        },
      }}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.textFaint,
        tabBarStyle: [styles.bar, { height: TAB_BAR_HEIGHT + insets.bottom }],
        tabBarLabelStyle: styles.label,
        tabBarItemStyle: styles.item,
        tabBarBackground: () => <TabGlide tabs={shown} />,
        // Labels under icons on every screen size, tablets and the web too,
        // so the pill always has the same shape to sit behind.
        tabBarLabelPosition: 'below-icon',
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('home') }} />
      <Tabs.Screen name="schedule" options={{ title: 'Schedule', tabBarIcon: icon('calendar') }} />
      <Tabs.Screen
        name="training"
        options={{
          title: 'Training',
          tabBarIcon: icon('fitness'),
          // Staff plan training from the Coach tab; they have no plan of their own.
          href: staff ? null : undefined,
        }}
      />
      <Tabs.Screen name="learn" options={{ title: 'Learn', tabBarIcon: icon('book') }} />
      <Tabs.Screen
        name="coach"
        options={{
          title: 'Coach',
          tabBarIcon: icon('clipboard'),
          // Hiding the tab is convenience, not authorization — RLS is.
          href: staff ? undefined : null,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: isAthlete(role) ? 'Me' : 'Profile',
          tabBarIcon: icon('person-circle'),
        }}
      />
    </Tabs>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
  bar: {
    backgroundColor: c.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    ...shadow.card,
  },
  label: {
    ...type.caption,
    fontSize: 11,
    fontWeight: '600',
    // type.caption carries lineHeight 16, which this only shrank the font of.
    // A 16-tall text box is taller than the room the tab bar gives a label, so
    // the descenders were sliced off. Set with the font size, not inherited.
    lineHeight: 14,
  },
  item: {},
});
