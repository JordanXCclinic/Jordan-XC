import { useEffect, useRef } from 'react';
import { Stack, router, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { LaunchScreen } from '../components/LaunchScreen';
import { OfflineBanner } from '../components/OfflineBanner';
import { UpdateBanner } from '../components/UpdateBanner';
import { AppearanceProvider, useAppearance, useTheme } from '../lib/appearance';
import { AthleteProvider } from '../lib/athlete';
import { AuthProvider, useAuth } from '../lib/auth';
import { reportError } from '../lib/errors';
import { useNotificationTaps } from '../lib/useNotificationTaps';
import { SUPPORT_EMAIL } from '../lib/legal';
import { lightColors, radius, spacing, stackHeaderFor, type } from '../lib/theme';

// Hold the splash until the session lookup finishes, so the app never flashes
// the sign-in screen at someone who is already signed in.
void SplashScreen.preventAutoHideAsync();

/**
 * Exported from the root layout, so expo-router shows this instead of a white
 * screen when a render throws anywhere in the app. A family at the trailhead
 * gets something they can act on, and a reviewer does not see a blank app.
 *
 * Deliberately the only screen that does not follow the theme: it can be shown
 * when the failure is the provider itself, so it reads the light palette
 * directly rather than a hook that could throw on the way to rendering.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const insets = useSafeAreaInsets();

  // Fire and forget: the person sees this screen whether or not the report
  // lands, and a failed report must not replace the explanation.
  useEffect(() => {
    void reportError(error);
  }, [error]);

  return (
    <View style={[errorStyles.root, { paddingTop: insets.top + spacing.xxl }]}>
      <ScrollView contentContainerStyle={errorStyles.content}>
        <View style={errorStyles.icon}>
          <Ionicons name="alert-circle" size={26} color={lightColors.danger} />
        </View>

        <Text style={errorStyles.title}>Something went wrong</Text>
        <Text style={errorStyles.body}>
          The app hit a problem it could not recover from on its own. Trying again
          usually clears it.
        </Text>

        {/* Plain Pressables, not the app's Button: that reads the theme from a
            provider which may be exactly what failed. Nothing on this screen
            may depend on the rest of the app working. */}
        <Pressable
          accessibilityRole="button"
          onPress={() => retry()}
          style={({ pressed }) => [errorStyles.primary, pressed && errorStyles.pressed]}
        >
          <Text style={errorStyles.primaryLabel}>Try again</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() =>
            void WebBrowser.openBrowserAsync(
              `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Jordan XC app problem')}` +
                `&body=${encodeURIComponent(`What happened:\n\n\n---\n${error.message}`)}`
            )
          }
          style={({ pressed }) => [errorStyles.secondary, pressed && errorStyles.pressed]}
        >
          <Text style={errorStyles.secondaryLabel}>Tell the clinic</Text>
        </Pressable>

        {/* The message is kept visible rather than hidden behind a build flag:
            when a parent emails about a problem, this is what makes it fixable. */}
        <Text style={errorStyles.detail} selectable>
          {error.message}
        </Text>
      </ScrollView>
    </View>
  );
}

const errorStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: lightColors.background },
  content: { padding: spacing.xl, gap: spacing.lg },
  icon: {
    width: 52,
    height: 52,
    borderRadius: radius.pill,
    backgroundColor: lightColors.dangerTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    minHeight: 54,
    borderRadius: radius.lg,
    backgroundColor: lightColors.primarySurface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  primaryLabel: { ...type.bodyStrong, color: lightColors.textInverse, fontSize: 16 },
  secondary: {
    minHeight: 54,
    borderRadius: radius.lg,
    backgroundColor: lightColors.surface,
    borderWidth: 1,
    borderColor: lightColors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  secondaryLabel: { ...type.bodyStrong, color: lightColors.text, fontSize: 16 },
  pressed: { opacity: 0.85 },
  title: { ...type.display, color: lightColors.text, fontSize: 26 },
  body: { ...type.body, color: lightColors.textMuted },
  detail: {
    ...type.caption,
    color: lightColors.textFaint,
    backgroundColor: lightColors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
});

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      {/* Appearance sits outermost so every provider below, and the navigator
          itself, can read the active palette. */}
      <AppearanceProvider>
        <AuthProvider>
          <AthleteProvider>
            <Shell />
          </AthleteProvider>
        </AuthProvider>
      </AppearanceProvider>
    </SafeAreaProvider>
  );
}

/** Inside the provider, so the navigator's own chrome follows the theme too. */
function Shell() {
  const c = useTheme();
  const { scheme } = useAppearance();
  const { session, profileLoaded } = useAuth();

  // Only navigate once there is somewhere to navigate to: pushing a route
  // before the gate has resolved would land on the sign-in screen.
  useNotificationTaps(Boolean(session) && profileLoaded);

  // Signing out has to leave the screen it happened on. The redirect to
  // sign-in lives in the tab layout, so a sign-out from Settings — a screen
  // stacked above the tabs — changed nothing visible until back was pressed
  // and the tabs were uncovered. Watching the session here covers every way
  // out: the Settings button, "Use a different account", and a session that
  // lapses by itself. Only the change from signed in to signed out counts;
  // the first render with no session is the tab layout's to handle.
  const hadSession = useRef(Boolean(session));
  useEffect(() => {
    const signedOut = hadSession.current && !session;
    hadSession.current = Boolean(session);
    if (!signedOut) return;
    if (router.canDismiss()) router.dismissAll();
    router.replace('/sign-in');
  }, [session]);

  const header = { ...stackHeaderFor(c), headerShown: true };

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <UpdateBanner />
      <OfflineBanner />
      <Gate>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: c.background },
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="sign-in" options={{ animation: 'fade' }} />
          <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
          <Stack.Screen name="profile-setup" options={{ animation: 'fade' }} />
          <Stack.Screen name="photos" options={{ ...header, title: 'Clinic photos' }} />
          <Stack.Screen name="meetings" options={{ ...header, title: 'Meet with Coach' }} />
          <Stack.Screen name="athlete-form" options={{ ...header, title: 'Athlete profile' }} />
          <Stack.Screen name="settings" options={{ ...header, title: 'Settings' }} />
          <Stack.Screen name="post/[id]" options={{ ...header, title: '' }} />
        </Stack>
      </Gate>
      {/* Last, so it covers the banners too until the app is ready. */}
      <LaunchScreen />
    </>
  );
}

function Gate({ children }: { children: React.ReactNode }) {
  const c = useTheme();

  // LaunchScreen takes the phone's splash down once it has drawn the same logo
  // in its place. Belt and braces: if that never happens, the splash still
  // comes down rather than leaving the app stuck on the logo.
  useEffect(() => {
    const timer = setTimeout(() => void SplashScreen.hideAsync(), 4000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      {children}
    </View>
  );
}
