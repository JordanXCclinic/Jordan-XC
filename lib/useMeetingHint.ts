import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { meetingButtonHint, nextMeeting } from './meetings';
import { isSupabaseConfigured, supabase } from './supabase';

/**
 * The line under a "Meet with Coach" button, for one runner. Re-read whenever
 * the screen comes back into view, so it is right after booking or cancelling.
 * Null until it has loaded, and always without a backend.
 */
export function useMeetingHint(athleteId: string | null | undefined, refreshKey = 0): string | null {
  const [hint, setHint] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!isSupabaseConfigured) return;
      let live = true;

      void (async () => {
        const nowIso = new Date().toISOString();
        const [open, booked] = await Promise.all([
          // Row-level security already hides other families' bookings, so
          // these are the times anyone could book.
          supabase
            .from('meeting_slots')
            .select('id', { count: 'exact', head: true })
            .is('booked_for', null)
            .is('done_at', null)
            .gte('starts_at', nowIso),
          athleteId
            ? supabase
                .from('meeting_slots')
                .select('starts_at, duration_minutes')
                .eq('booked_for', athleteId)
                .is('done_at', null)
                .gte('starts_at', new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString())
                .order('starts_at', { ascending: true })
                .limit(5)
            : Promise.resolve({ data: [], error: null }),
        ]);
        if (!live || open.error) return;
        const next = nextMeeting(
          ((booked.data as { starts_at: string; duration_minutes: number }[] | null) ?? [])
        );
        setHint(meetingButtonHint(next, open.count ?? 0));
      })();

      return () => {
        live = false;
      };
    }, [athleteId, refreshKey])
  );

  return hint;
}
