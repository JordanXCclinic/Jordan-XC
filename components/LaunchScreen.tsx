import { useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { useReducedMotion } from '../lib/a11y';
import { useAuth } from '../lib/auth';
import { brand } from '../lib/theme';

/**
 * The size the screen before this one draws the logo at, so nothing moves at
 * the handover: on phones the launch screen (app.json, expo-splash-screen
 * imageWidth), on the web the page's own boot badge (scripts/build-web-shell.js).
 */
const LOGO = Platform.OS === 'web' ? 128 : 180;
/** From the middle of the screen to the bottom of the drawn logo: the image has clear space around it. */
const LOGO_HALF = Math.round((LOGO * (940 - 512)) / 1024);
const BAR = Math.round(LOGO * 0.83);

/** Long enough that the bar is seen to fill rather than flicker past. */
const MIN_MS = 700;
/** However the session lookup goes, the app is never stuck behind this. */
const MAX_MS = 6000;

const nativeDriver = Platform.OS !== 'web';

/**
 * What opening the app looks like: the phone's launch screen, the clinic logo
 * on navy, carries straight on with a loading bar under the logo that fills
 * while the account loads, then fades into the app. It is drawn over the app,
 * which loads underneath it, so it never makes the app itself any slower.
 */
export function LaunchScreen() {
  const { session, loading, profileLoaded } = useAuth();
  const calm = useReducedMotion();
  const ready = !loading && (!session || profileLoaded);

  const progress = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const [minDone, setMinDone] = useState(false);
  const [gone, setGone] = useState(false);
  const finishing = useRef(false);

  const finish = useRef(() => {
    if (finishing.current) return;
    finishing.current = true;
    progress.stopAnimation();
    Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: nativeDriver }),
      Animated.timing(fade, { toValue: 0, duration: 280, delay: 80, useNativeDriver: nativeDriver }),
    ]).start(() => setGone(true));
  }).current;

  useEffect(() => {
    // Fills fast, then slows, so it is always seen to be getting somewhere.
    Animated.timing(progress, {
      toValue: 0.85,
      duration: 2400,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: nativeDriver,
    }).start();
    const min = setTimeout(() => setMinDone(true), MIN_MS);
    const max = setTimeout(finish, MAX_MS);
    // If the logo never reports in, the phone's launch screen still comes down.
    const splash = setTimeout(() => void SplashScreen.hideAsync(), 1500);
    return () => {
      clearTimeout(min);
      clearTimeout(max);
      clearTimeout(splash);
    };
  }, [finish, progress]);

  useEffect(() => {
    if (!ready || !minDone) return;
    // Ready has to hold for a moment: the session arriving reads as ready for
    // one render, just before the profile starts loading.
    const settle = setTimeout(finish, 120);
    return () => clearTimeout(settle);
  }, [ready, minDone, finish]);

  if (gone) return null;

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.root, { opacity: calm ? 1 : fade }]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Jordan XC Clinic is loading"
    >
      <StatusBar style="light" />
      <Image
        source={require('../assets/splash-icon.png')}
        style={styles.logo}
        contentFit="contain"
        // Swap with the phone's launch screen only once the logo is drawn
        // here too, so the handover cannot be seen.
        onDisplay={() => void SplashScreen.hideAsync()}
      />
      <View style={styles.barRow} pointerEvents="none">
        <View style={styles.track}>
          <Animated.View
            style={[
              styles.fill,
              { transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-BAR, 0] }) }] },
            ]}
          />
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: brand.navy, alignItems: 'center', justifyContent: 'center', zIndex: 1000, elevation: 1000 },
  logo: { width: LOGO, height: LOGO },
  barRow: { position: 'absolute', left: 0, right: 0, top: '50%', marginTop: LOGO_HALF + 28, alignItems: 'center' },
  track: { width: BAR, height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.22)' },
  fill: { width: BAR, height: 4, borderRadius: 2, backgroundColor: brand.white },
});
