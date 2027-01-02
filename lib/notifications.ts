import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { supabase } from './supabase';

export type NotificationPrefs = {
  announcements: boolean;
  /** Quick reminders a coach sends straight to phones (0045). */
  coach_reminders: boolean;
  practices: boolean;
  workouts: boolean;
  learn: boolean;
  meetings: boolean;
  /** The 7 PM nudge when today's workout isn't logged (0042). */
  reminders: boolean;
};

/** Everything on: what a new member starts with once they allow notifications. */
export const DEFAULT_PREFS: NotificationPrefs = {
  announcements: true,
  coach_reminders: true,
  practices: true,
  workouts: true,
  learn: true,
  meetings: true,
  reminders: true,
};

export const PREF_LABELS: Record<keyof NotificationPrefs, { title: string; hint: string }> = {
  announcements: {
    title: 'Clinic news',
    hint: 'Practice changes and anything time-sensitive.',
  },
  coach_reminders: {
    title: 'Coach reminders',
    hint: 'Quick notes from the coaches, like what to bring tomorrow.',
  },
  practices: { title: 'Schedule changes', hint: 'When a practice is added or moved.' },
  workouts: { title: 'New workouts', hint: 'When a coach posts training for you.' },
  learn: { title: 'Learn sessions', hint: 'New articles and videos from the coaches.' },
  meetings: { title: 'Meetings', hint: 'New open times, bookings, changes, and a reminder an hour before.' },
  reminders: {
    title: 'Log reminders',
    hint: 'At 7 PM if today’s workout or race isn’t logged yet.',
  },
};

/** Expo needs the EAS project id to mint a token; it is absent until EAS is set up. */
function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? undefined;
}

/**
 * Asks for permission and stores the token against the signed-in profile.
 *
 * Called from Settings when someone switches notifications on, and once by
 * useAutoNotifications when they first reach the app after signing up — never
 * before that: a permission prompt before anyone knows what the app is gets
 * denied, and iOS only offers it once.
 */
export async function enableNotifications(
  profileId: string
): Promise<{ ok: boolean; error: string | null }> {
  if (Platform.OS === 'web') {
    return { ok: false, error: 'Notifications work in the phone app, not in a browser.' };
  }

  // Simulators cannot receive a push, and asking there returns a token that
  // never delivers.
  if (!Device.isDevice) {
    return { ok: false, error: 'Notifications only work on a real phone, not a simulator.' };
  }

  const existing = await Notifications.getPermissionsAsync();
  const granted =
    existing.granted ||
    (await Notifications.requestPermissionsAsync()).granted;

  if (!granted) {
    return {
      ok: false,
      error: 'Notifications are turned off for this app. You can turn them on in your phone settings.',
    };
  }

  // Android shows nothing without a channel, and silently drops the rest.
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Clinic news',
      importance: Notifications.AndroidImportance.DEFAULT,
      lightColor: '#003482',
    });
  }

  const id = projectId();
  if (!id) {
    return { ok: false, error: 'Push is not configured for this build yet.' };
  }

  try {
    const token = await Notifications.getExpoPushTokenAsync({ projectId: id });
    const { error } = await supabase
      .from('profiles')
      .update({ push_token: token.data })
      .eq('id', profileId);
    return error ? { ok: false, error: error.message } : { ok: true, error: null };
  } catch (problem) {
    return {
      ok: false,
      error: problem instanceof Error ? problem.message : 'Could not register for notifications.',
    };
  }
}

/** Clearing the token is what actually stops the pushes; the switch alone would not. */
export async function disableNotifications(profileId: string): Promise<string | null> {
  const { error } = await supabase
    .from('profiles')
    .update({ push_token: null })
    .eq('id', profileId);
  return error?.message ?? null;
}

export async function savePrefs(
  profileId: string,
  prefs: NotificationPrefs
): Promise<string | null> {
  const { error } = await supabase
    .from('profiles')
    .update({ notification_prefs: prefs })
    .eq('id', profileId);
  return error?.message ?? null;
}
