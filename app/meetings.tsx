import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { TextField } from '../components/Field';
import { EmptyState, LoadingState, Screen, SectionHeader } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { SharedList } from '../components/SharedItems';
import { fetchShared, type MeetingAttachment } from '../lib/meetingFiles';
import { dayChipLabel, groupByDay } from '../lib/meetings';
import { useAthlete } from '../lib/athlete';
import { useAuth } from '../lib/auth';
import { firstName, formatDayHeading, formatRelative, formatTime } from '../lib/format';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { MEETING_MODE_LABELS,
  MEETING_REQUEST_COLUMNS,
  MEETING_SLOT_COLUMNS,
  isCoach,
  type MeetingRequest,
  type MeetingSlot,
} from '../lib/types';
import { radius, spacing, type, type Palette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/appearance';
import { useReducedMotion } from '../lib/a11y';

/** What the bottom sheet is confirming. */
type SheetState =
  | { kind: 'book'; slot: MeetingSlot }
  | { kind: 'move'; from: MeetingSlot; to: MeetingSlot }
  | { kind: 'ask' }
  | null;

const ALL_DAYS = 'all';

const when = (slot: MeetingSlot) => `${formatDayHeading(slot.starts_at)} at ${formatTime(slot.starts_at)}`;

export default function Meetings() {

  const c = useTheme();
  const calm = useReducedMotion();

  const styles = useThemedStyles(makeStyles);

  const { role } = useAuth();
  const { athletes, activeAthleteId, setActiveAthleteId, activeAthlete } = useAthlete();
  const staff = isCoach(role);

  const [slots, setSlots] = useState<MeetingSlot[]>([]);
  /** Links and PDFs the coach shared with each meeting (0038). */
  const [shared, setShared] = useState<Record<string, MeetingAttachment[]>>({});
  /** This runner's latest request for a time that a coach has not ticked off yet. */
  const [request, setRequest] = useState<MeetingRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [sheet, setSheet] = useState<SheetState>(null);
  /** The booking being moved to another time, while the family picks one. */
  const [moving, setMoving] = useState<MeetingSlot | null>(null);
  const [day, setDay] = useState<string>(ALL_DAYS);
  const [topic, setTopic] = useState('');
  const [ask, setAsk] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    // RLS returns open times plus this family's own bookings, and nothing else.
    // Ones the coach has checked off are finished with, so they are left out.
    const [{ data }, requests] = await Promise.all([
      supabase
        .from('meeting_slots')
        .select(MEETING_SLOT_COLUMNS)
        .is('done_at', null)
        .gte('starts_at', new Date().toISOString())
        .order('starts_at', { ascending: true })
        .limit(80),
      activeAthleteId && !staff
        ? supabase
            .from('meeting_requests')
            .select(MEETING_REQUEST_COLUMNS)
            .eq('athlete_id', activeAthleteId)
            .is('handled_at', null)
            .gte('created_at', new Date(Date.now() - 30 * 86_400_000).toISOString())
            .order('created_at', { ascending: false })
            .limit(1)
        : Promise.resolve({ data: [] as MeetingRequest[] }),
    ]);
    const rows = (data as MeetingSlot[] | null) ?? [];
    setSlots(rows);
    setRequest(((requests.data as MeetingRequest[] | null) ?? [])[0] ?? null);
    setShared(await fetchShared(rows.map((slot) => slot.id)));
    setLoading(false);
  }, [activeAthleteId, staff]);

  useEffect(() => {
    void load();
  }, [load]);

  const mine = useMemo(() => slots.filter((slot) => slot.booked_for !== null), [slots]);
  const open = useMemo(() => slots.filter((slot) => slot.booked_for === null), [slots]);
  const days = useMemo(() => groupByDay(open), [open]);
  // A day that has since filled up falls back to every day, rather than an empty list.
  const shownDay = days.some((d) => d.key === day) ? day : ALL_DAYS;
  const shownDays = shownDay === ALL_DAYS ? days : days.filter((d) => d.key === shownDay);

  const canBook = Boolean(activeAthleteId);
  const runnerName = (id: string | null) => athletes.find((a) => a.id === id)?.full_name ?? null;

  function openSheet(next: SheetState) {
    setSheet(next);
    setSheetError(null);
  }

  function closeSheet() {
    setSheet(null);
    setSheetError(null);
  }

  function startMoving(slot: MeetingSlot) {
    setMoving(slot);
    setNotice(null);
    setError(null);
    scrollRef.current?.scrollTo({ y: 0, animated: !calm });
  }

  async function confirmBooking(slot: MeetingSlot) {
    if (!activeAthleteId) return;
    setBusy(true);
    setSheetError(null);

    const { error: rpcError } = await supabase.rpc('book_meeting_slot', {
      p_slot: slot.id,
      p_athlete: activeAthleteId,
      p_topic: topic.trim() || null,
    });

    setBusy(false);
    if (rpcError) {
      setSheetError(rpcError.message);
      return;
    }

    closeSheet();
    setTopic('');
    setNotice(`Booked for ${when(slot)}.`);
    await load();
  }

  async function confirmMove(from: MeetingSlot, to: MeetingSlot) {
    setBusy(true);
    setSheetError(null);

    // One step on the server: the new time is taken and the old one let go
    // together, so a family never ends up with neither.
    const { error: rpcError } = await supabase.rpc('move_meeting_booking', { p_from: from.id, p_to: to.id });

    setBusy(false);
    if (rpcError) {
      setSheetError(rpcError.message);
      return;
    }

    closeSheet();
    setMoving(null);
    setNotice(`Moved to ${when(to)}. Coach can see the change.`);
    await load();
  }

  async function sendRequest() {
    if (!activeAthleteId) return;
    setBusy(true);
    setSheetError(null);

    const { data, error: rpcError } = await supabase.rpc('request_meeting_time', {
      p_athlete: activeAthleteId,
      p_message: ask.trim(),
    });

    setBusy(false);
    if (rpcError) {
      setSheetError(rpcError.message);
      return;
    }

    closeSheet();
    setAsk('');
    setRequest((data as MeetingRequest | null) ?? null);
    setNotice('Sent to Coach. They will open a time or reach out.');
  }

  async function cancel(slot: MeetingSlot) {
    setNotice(null);
    const { error: rpcError } = await supabase.rpc('cancel_meeting_booking', { p_slot: slot.id });
    if (rpcError) setError(rpcError.message);
    await load();
  }

  return (
    <Screen
      inStack
      title="Meet with Coach"
      subtitle="Pick a time that works. Coaches post new ones as the summer goes."
      onRefresh={load}
      scrollRef={scrollRef}
    >
      {athletes.length > 1 && !moving ? (
        <SegmentedControl
          options={athletes.map((athlete) => ({
            value: athlete.id,
            label: firstName(athlete.full_name),
          }))}
          value={activeAthleteId ?? athletes[0]!.id}
          onChange={setActiveAthleteId}
        />
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? (
        <View style={styles.notice}>
          <Ionicons name="checkmark-circle" size={18} color={c.success} />
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      ) : null}

      {loading ? (
        <LoadingState />
      ) : (
        <>
          {moving ? (
            <Card accent="primary">
              <Text style={styles.kicker}>Changing your time</Text>
              <Text style={styles.movingTitle}>Pick a new time below</Text>
              <Text style={styles.meta}>
                You keep {when(moving)} until you choose another.
              </Text>
              <Button
                label="Keep my time"
                variant="secondary"
                onPress={() => setMoving(null)}
                style={styles.keep}
              />
            </Card>
          ) : mine.length > 0 ? (
            <>
              <SectionHeader title="Booked" />
              {mine.map((slot) => (
                <Card key={slot.id} accent="primary">
                  <View style={styles.head}>
                    <Text style={styles.day}>{formatDayHeading(slot.starts_at)}</Text>
                    <Badge label={formatRelative(slot.starts_at)} tone="primary" />
                  </View>
                  <Text style={styles.time}>{formatTime(slot.starts_at)}</Text>
                  <Text style={styles.meta}>
                    {MEETING_MODE_LABELS[slot.mode]}
                    {slot.location ? ` · ${slot.location}` : ''} · {slot.duration_minutes} min
                    {athletes.length > 1 && runnerName(slot.booked_for)
                      ? ` · For ${firstName(runnerName(slot.booked_for))}`
                      : ''}
                  </Text>
                  {slot.set_by_coach && slot.notes ? <Text style={styles.notes}>{slot.notes}</Text> : null}
                  {slot.topic ? <Text style={styles.topic}>&ldquo;{slot.topic}&rdquo;</Text> : null}
                  <SharedList items={shared[slot.id] ?? []} />
                  {slot.set_by_coach ? (
                    // The coach arranged this one directly, so it changes the
                    // same way; cancelling here would offer the time to others.
                    <Text style={styles.setBy}>Coach set this up with you. To change it, text Coach.</Text>
                  ) : (
                    <View style={styles.bookedActions}>
                      {!staff && open.length > 0 ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => startMoving(slot)}
                          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
                        >
                          <Ionicons name="swap-horizontal" size={16} color={c.primary} />
                          <Text style={styles.changeText}>Change time</Text>
                        </Pressable>
                      ) : null}
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void cancel(slot)}
                        style={({ pressed }) => [styles.action, pressed && styles.pressed]}
                      >
                        <Ionicons name="close-circle-outline" size={16} color={c.danger} />
                        <Text style={styles.cancelText}>Cancel</Text>
                      </Pressable>
                    </View>
                  )}
                </Card>
              ))}
            </>
          ) : null}

          <SectionHeader title={moving ? 'Open times to move to' : 'Open times'} />

          {days.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
            >
              {[{ key: ALL_DAYS, label: 'All days', count: open.length }, ...days.map((d) => ({
                key: d.key,
                label: dayChipLabel(d.date),
                count: d.slots.length,
              }))].map((chip) => {
                const selected = chip.key === shownDay;
                return (
                  <Pressable
                    key={chip.key}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${chip.label}, ${chip.count} open`}
                    onPress={() => setDay(chip.key)}
                    style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && styles.pressed]}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{chip.label}</Text>
                    <Text style={[styles.chipCount, selected && styles.chipTextSelected]}>{chip.count}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          {open.length === 0 ? (
            <EmptyState
              icon="time-outline"
              message={
                staff
                  ? 'No open times right now. Add them from Coach → Meetings.'
                  : 'No open times right now. Coaches add them through the summer, or you can ask for one below.'
              }
            />
          ) : (
            shownDays.map((group) => (
              <View key={group.key} style={styles.group}>
                <Text style={styles.groupHeading}>{formatDayHeading(group.date)}</Text>
                {group.slots.map((slot) => (
                  <Card key={slot.id}>
                    <View style={styles.head}>
                      <View style={styles.headText}>
                        <Text style={styles.time}>{formatTime(slot.starts_at)}</Text>
                        <Text style={styles.meta}>
                          {MEETING_MODE_LABELS[slot.mode]}
                          {slot.location ? ` · ${slot.location}` : ''} · {slot.duration_minutes} min
                        </Text>
                      </View>
                      {!staff ? (
                        <Button
                          label={moving ? 'Move here' : 'Book'}
                          onPress={() => {
                            if (moving) {
                              openSheet({ kind: 'move', from: moving, to: slot });
                            } else {
                              setTopic('');
                              openSheet({ kind: 'book', slot });
                            }
                          }}
                          disabled={!canBook}
                        />
                      ) : null}
                    </View>
                    {slot.notes ? <Text style={styles.notes}>{slot.notes}</Text> : null}
                    <SharedList items={shared[slot.id] ?? []} />
                  </Card>
                ))}
              </View>
            ))
          )}

          {!staff && canBook && !moving ? (
            request ? (
              <Card>
                <View style={styles.askHead}>
                  <Ionicons name="paper-plane" size={18} color={c.primary} />
                  <Text style={styles.askTitle}>You asked for a time</Text>
                </View>
                <Text style={styles.topic}>&ldquo;{request.message}&rdquo;</Text>
                <Text style={styles.meta}>
                  Sent {formatRelative(request.created_at)}. Coach will open a time or reach out.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => openSheet({ kind: 'ask' })}
                  style={({ pressed }) => [styles.askAgain, pressed && styles.pressed]}
                >
                  <Text style={styles.changeText}>Add more detail</Text>
                </Pressable>
              </Card>
            ) : (
              <Card>
                <View style={styles.askHead}>
                  <Ionicons name="calendar-outline" size={18} color={c.primary} />
                  <Text style={styles.askTitle}>
                    {open.length === 0 ? 'Need a time?' : 'None of these work?'}
                  </Text>
                </View>
                <Text style={styles.notes}>
                  Tell Coach which days and times are good, and they will open one or set up a call.
                </Text>
                <Button
                  label="Ask for a time"
                  variant="secondary"
                  icon="chatbubble-ellipses-outline"
                  onPress={() => openSheet({ kind: 'ask' })}
                  style={styles.keep}
                />
              </Card>
            )
          ) : null}

          {!canBook && !staff ? (
            <Text style={styles.hint}>
              Booking needs a linked athlete. Once your runner redeems their code you can book
              on their behalf.
            </Text>
          ) : null}
        </>
      )}

      <Modal
        visible={sheet !== null}
        transparent
        animationType={calm ? 'none' : 'slide'}
        onRequestClose={closeSheet}
      >
        <Pressable style={styles.backdrop} onPress={closeSheet} />
        <View style={styles.sheet}>
          <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
            {sheet?.kind === 'book' ? (
              <>
                <Text style={styles.sheetKicker}>Confirm your time</Text>
                <Text style={styles.sheetTitle}>{when(sheet.slot)}</Text>
                {activeAthlete ? <Text style={styles.meta}>For {activeAthlete.full_name}</Text> : null}
                <TextField
                  label="What would you like to talk about?"
                  value={topic}
                  onChangeText={setTopic}
                  placeholder="Race schedule and summer mileage."
                  hint="Optional, but it helps the coach come prepared."
                  multiline
                />
              </>
            ) : sheet?.kind === 'move' ? (
              <>
                <Text style={styles.sheetKicker}>Change your time</Text>
                <Text style={styles.sheetTitle}>{when(sheet.to)}</Text>
                <Text style={styles.meta}>
                  Instead of {when(sheet.from)}
                  {runnerName(sheet.from.booked_for) ? ` · For ${runnerName(sheet.from.booked_for)}` : ''}
                </Text>
                <Text style={styles.notes}>
                  Your old time opens up for other families. Anything you wrote for Coach comes with you.
                </Text>
              </>
            ) : sheet?.kind === 'ask' ? (
              <>
                <Text style={styles.sheetKicker}>Ask for a time</Text>
                <Text style={styles.sheetTitle}>When works for you?</Text>
                {activeAthlete ? <Text style={styles.meta}>For {activeAthlete.full_name}</Text> : null}
                <TextField
                  label="Days and times"
                  value={ask}
                  onChangeText={setAsk}
                  placeholder="Weekday evenings after 6, or Saturday morning."
                  hint="Only the coaches see this."
                  maxLength={500}
                  multiline
                />
              </>
            ) : null}

            {sheetError ? <Text style={styles.error}>{sheetError}</Text> : null}

            <View style={styles.actions}>
              <Button label="Back" variant="secondary" onPress={closeSheet} style={styles.flex} />
              {sheet?.kind === 'book' ? (
                <Button
                  label="Book it"
                  loading={busy}
                  onPress={() => void confirmBooking(sheet.slot)}
                  style={styles.flex}
                />
              ) : sheet?.kind === 'move' ? (
                <Button
                  label="Move it"
                  loading={busy}
                  onPress={() => void confirmMove(sheet.from, sheet.to)}
                  style={styles.flex}
                />
              ) : sheet?.kind === 'ask' ? (
                <Button
                  label="Send to Coach"
                  loading={busy}
                  disabled={!ask.trim()}
                  onPress={() => void sendRequest()}
                  style={styles.flex}
                />
              ) : null}
            </View>
          </ScrollView>
        </View>
      </Modal>
    </Screen>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  headText: { flex: 1 },
  day: { ...type.overline, color: c.textFaint },
  time: { ...type.title, color: c.primary, marginTop: 2 },
  meta: { ...type.caption, color: c.textMuted, marginTop: spacing.xs },
  notes: { ...type.body, color: c.textMuted, marginTop: spacing.sm },
  topic: { ...type.body, color: c.text, fontStyle: 'italic', marginTop: spacing.sm },
  bookedActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xl,
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  action: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32 },
  pressed: { opacity: 0.7 },
  changeText: { ...type.label, color: c.primary },
  cancelText: { ...type.label, color: c.danger },
  setBy: {
    ...type.caption,
    color: c.textMuted,
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  kicker: { ...type.overline, color: c.primary },
  movingTitle: { ...type.heading, color: c.text, marginTop: spacing.xs },
  keep: { marginTop: spacing.md, alignSelf: 'flex-start' },
  chips: { gap: spacing.sm, paddingRight: spacing.md },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    minHeight: 40,
  },
  chipSelected: { backgroundColor: c.primarySurface, borderColor: c.primary },
  chipText: { ...type.label, color: c.textMuted },
  chipCount: { ...type.caption, color: c.textFaint },
  chipTextSelected: { color: c.textInverse },
  group: { gap: spacing.md },
  groupHeading: { ...type.overline, color: c.textFaint },
  askHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  askTitle: { ...type.heading, color: c.text },
  askAgain: { marginTop: spacing.md, alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: c.successTint,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  noticeText: { ...type.caption, color: c.text, flex: 1 },
  error: { ...type.caption, color: c.danger },
  hint: { ...type.caption, color: c.textFaint, textAlign: 'center' },
  backdrop: { flex: 1, backgroundColor: c.overlay },
  sheet: {
    backgroundColor: c.background,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: '80%',
  },
  sheetContent: { padding: spacing.xl, gap: spacing.lg },
  sheetKicker: { ...type.overline, color: c.primary },
  sheetTitle: { ...type.title, color: c.text },
  actions: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
});
