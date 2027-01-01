import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { meetingButtonHint, nextMeeting } from './meetings';
import { isSupabaseConfigured, supabase } from './supabase';

export type MeetingStatus = {
  /** The short line, such as "3 open times" or "Next: Tomorrow 7:00 PM". */
  hint: string;
  /** Times anyone could book right now. */
  openCount: number;
  /** This runner's next meeting, if they have one. */
  next: { starts_at: string; duration_minutes: number } | null;
};

/**
 * Where a runner stands with "Meet with Coach". Re-read whenever the screen
 * comes back into view, so it is right after booking or cancelling. Null until
 * it has loaded, and always without a backend.
 */
export function useMeetingStatus(athleteId: string | null | undefined, refreshKey = 0): MeetingStatus | null {
  const [status, setStatus] = useState<MeetingStatus | null>(null);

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
        const openCount = open.count ?? 0;
        setStatus({ hint: meetingButtonHint(next, openCount), openCount, next });
      })();

      return () => {
        live = false;
      };
    }, [athleteId, refreshKey])
  );

  return status;
}

/** The line under a "Meet with Coach" button, for one runner. */
export function useMeetingHint(athleteId: string | null | undefined, refreshKey = 0): string | null {
  return useMeetingStatus(athleteId, refreshKey)?.hint ?? null;
}
