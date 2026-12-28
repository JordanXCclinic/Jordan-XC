import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Badge } from '../../../components/Badge';
import { confirmDestructive } from '../../../lib/confirm';
import { Button } from '../../../components/Button';
import { Card } from '../../../components/Card';
import { ChipSelect, TextField } from '../../../components/Field';
import { DateTimeField } from '../../../components/DateTimeField';
import { EmptyState, LoadingState, Screen, SectionHeader } from '../../../components/Screen';
import { SegmentedControl } from '../../../components/SegmentedControl';
import { SharedEditor, SharedList, type EditorItem } from '../../../components/SharedItems';
import { useAuth } from '../../../lib/auth';
import { useDoneFlash } from '../../../lib/useDoneFlash';
import { firstName, formatDayHeading, formatRelative, formatTime } from '../../../lib/format';
import {
  addShared,
  fetchShared,
  linkTitle,
  removeShared,
  type MeetingAttachment,
  type NewShared,
} from '../../../lib/meetingFiles';
import { isSupabaseConfigured, supabase } from '../../../lib/supabase';
import { MEETING_MODE_LABELS,
  MEETING_REQUEST_COLUMNS,
  MEETING_SLOT_COLUMNS,
  type MeetingMode,
  type MeetingRequest,
  type MeetingSlot,
} from '../../../lib/types';
import { spacing, type, type Palette } from '../../../lib/theme';
import { useTheme, useThemedStyles } from '../../../lib/appearance';

const DURATIONS = [
  { value: '15', label: '15 min' },
  { value: '30', label: '30 min' },
  { value: '45', label: '45 min' },
  { value: '60', label: '1 hour' },
];

const MODES = (Object.keys(MEETING_MODE_LABELS) as MeetingMode[]).map((value) => ({
  value,
  label: MEETING_MODE_LABELS[value],
}));

type Form = 'call' | 'open';

const FORMS: { value: Form; label: string }[] = [
  { value: 'call', label: 'Add a call you set up' },
  { value: 'open', label: 'Open a time' },
];

type Runner = { id: string; full_name: string; role: string };

/** A link or PDF in a form: saved already, or shared once the meeting is saved. */
type Draft = EditorItem & { pending?: NewShared; saved?: MeetingAttachment };

let draftCount = 0;
function toDraft(item: NewShared): Draft {
  draftCount += 1;
  return {
    key: `new-${draftCount}`,
    title: item.title,
    kind: item.kind,
    detail: `${item.kind === 'pdf' ? 'PDF' : linkTitle(item.url)} · shared when you save`,
    pending: item,
  };
}
function fromSaved(item: MeetingAttachment): Draft {
  return {
    key: item.id,
    title: item.title,
    kind: item.storage_path ? 'pdf' : 'link',
    detail: item.storage_path ? 'PDF' : linkTitle(item.url ?? ''),
    saved: item,
  };
}

function defaultStart(hour = 16): Date {
  const start = new Date();
  start.setDate(start.getDate() + 1);
  start.setHours(hour, 0, 0, 0);
  return start;
}

const WHERE_PLACEHOLDER: Record<MeetingMode, string> = {
  phone: 'I’ll call your cell',
  video: 'Video link',
  in_person: 'Jemison Trail parking lot',
};

export default function CoachMeetings() {

  const c = useTheme();

  const styles = useThemedStyles(makeStyles);

  const { profile } = useAuth();
  const scrollRef = useRef<ScrollView>(null);
  const [slots, setSlots] = useState<MeetingSlot[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [runners, setRunners] = useState<Runner[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Form>('call');
  const [showDone, setShowDone] = useState(false);
  /** Links and PDFs shared with each meeting on the list (0038). */
  const [shared, setShared] = useState<Record<string, MeetingAttachment[]>>({});
  /** The meeting whose links and PDFs are open for changing, on the list. */
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [callItems, setCallItems] = useState<Draft[]>([]);
  const [callRemoved, setCallRemoved] = useState<MeetingAttachment[]>([]);
  const [openItems, setOpenItems] = useState<Draft[]>([]);
  const [checkError, setCheckError] = useState<string | null>(null);
  /** Families asking for a time when none of the open ones worked (0043). */
  const [requests, setRequests] = useState<MeetingRequest[]>([]);

  // A call already arranged with a family, usually by text.
  const [runnerId, setRunnerId] = useState<string | null>(null);
  const [showClinic, setShowClinic] = useState(false);
  const [callStart, setCallStart] = useState(() => defaultStart(18));
  const [callDuration, setCallDuration] = useState('30');
  const [callMode, setCallMode] = useState<MeetingMode>('phone');
  const [callWhere, setCallWhere] = useState('');
  const [callNote, setCallNote] = useState('');
  const [editing, setEditing] = useState<MeetingSlot | null>(null);
  const [callSaving, setCallSaving] = useState(false);
  const [callError, setCallError] = useState<string | null>(null);
  const [callDone, setCallDone] = useState<string | null>(null);

  // An open time for any family to claim.
  const [startsAt, setStartsAt] = useState(() => defaultStart());
  const [duration, setDuration] = useState('30');
  const [mode, setMode] = useState<MeetingMode>('in_person');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [posted, flashPosted] = useDoneFlash();
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);

    const [{ data }, { data: people }, { data: asked }] = await Promise.all([
      // A meeting stays on the list until it is checked off, so this reaches
      // back a month for ones that went by unchecked.
      supabase
        .from('meeting_slots')
        .select(MEETING_SLOT_COLUMNS)
        .gte('starts_at', new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())
        .order('starts_at', { ascending: true })
        .limit(200),
      supabase
        .from('profiles')
        .select('id, full_name, role')
        .in('role', ['athlete', 'private_client'])
        .order('full_name', { ascending: true }),
      supabase
        .from('meeting_requests')
        .select(MEETING_REQUEST_COLUMNS)
        .is('handled_at', null)
        .order('created_at', { ascending: true })
        .limit(50),
    ]);

    const rows = (data as MeetingSlot[] | null) ?? [];
    const everyone = (people as Runner[] | null) ?? [];
    const waiting = (asked as MeetingRequest[] | null) ?? [];
    setSlots(rows);
    setRequests(waiting);
    setShared(await fetchShared(rows.map((slot) => slot.id)));
    setRunners(everyone);

    // Runners are already loaded, so who booked what needs no query of its own.
    const map: Record<string, string> = {};
    for (const person of everyone) map[person.id] = person.full_name;
    const missing = [
      ...new Set(
        [
          ...rows.map((slot) => slot.booked_for),
          ...waiting.flatMap((request) => [request.athlete_id, request.requested_by]),
        ].filter((id) => id && !map[id])
      ),
    ] as string[];
    if (missing.length > 0) {
      const { data: others } = await supabase.from('profiles').select('id, full_name').in('id', missing);
      for (const person of (others as { id: string; full_name: string }[] | null) ?? []) {
        map[person.id] = person.full_name;
      }
    }
    setNames(map);

    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const runnerOptions = useMemo(
    () =>
      runners
        .filter((runner) => showClinic || runner.role === 'private_client' || runner.id === runnerId)
        .map((runner) => ({ value: runner.id, label: runner.full_name })),
    [runners, showClinic, runnerId]
  );

  function resetCall() {
    setEditing(null);
    setRunnerId(null);
    setCallStart(defaultStart(18));
    setCallDuration('30');
    setCallMode('phone');
    setCallWhere('');
    setCallNote('');
    setCallError(null);
    setCallItems([]);
    setCallRemoved([]);
  }

  /** Saves a form's links and PDFs onto a meeting once the meeting itself is saved. */
  async function commitShared(slotId: string, items: Draft[], removed: MeetingAttachment[]): Promise<string | null> {
    if (!profile) return null;
    const problems: string[] = [];
    for (const item of removed) {
      const problem = await removeShared(item);
      if (problem) problems.push(`${item.title}: ${problem}`);
    }
    for (const item of items) {
      if (!item.pending) continue;
      const problem = await addShared(slotId, item.pending, profile.id);
      if (problem) problems.push(`${item.title}: ${problem}`);
    }
    return problems.length > 0 ? `The meeting saved, but not everything was shared. ${problems.join(' ')}` : null;
  }

  /** Shares or unshares straight away, from a meeting already on the list. */
  async function refreshShared(slotId: string) {
    const one = await fetchShared([slotId]);
    setShared((all) => ({ ...all, [slotId]: one[slotId] ?? [] }));
  }
  async function shareNow(slotId: string, item: NewShared): Promise<string | null> {
    if (!profile) return null;
    const problem = await addShared(slotId, item, profile.id);
    if (!problem) await refreshShared(slotId);
    return problem;
  }
  async function unshareNow(slotId: string, key: string): Promise<string | null> {
    const item = shared[slotId]?.find((entry) => entry.id === key);
    if (!item) return null;
    const problem = await removeShared(item);
    if (!problem) await refreshShared(slotId);
    return problem;
  }

  /** Starts a call for the runner who asked, with the form scrolled into view. */
  function setUpFromRequest(request: MeetingRequest) {
    const runner = runners.find((person) => person.id === request.athlete_id);
    resetCall();
    setForm('call');
    setRunnerId(request.athlete_id);
    if (runner && runner.role !== 'private_client') setShowClinic(true);
    setCallNote('');
    setCallDone(null);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  /** Ticks a request off. It leaves the list first; a failure puts it back. */
  async function markHandled(request: MeetingRequest) {
    setCheckError(null);
    setRequests((all) => all.filter((r) => r.id !== request.id));
    const { error: rpcError } = await supabase.rpc('set_meeting_request_handled', {
      p_request: request.id,
      p_handled: true,
    });
    if (rpcError) {
      setRequests((all) => [...all, request].sort((a, b) => a.created_at.localeCompare(b.created_at)));
      setCheckError(`That did not save. ${rpcError.message}`);
    }
  }

  function startEditing(slot: MeetingSlot) {
    const runner = runners.find((person) => person.id === slot.booked_for);
    setForm('call');
    setEditing(slot);
    setRunnerId(slot.booked_for);
    if (runner && runner.role !== 'private_client') setShowClinic(true);
    setCallStart(new Date(slot.starts_at));
    setCallDuration(String(slot.duration_minutes));
    setCallMode(slot.mode);
    setCallWhere(slot.location ?? '');
    setCallNote(slot.notes ?? '');
    setCallItems((shared[slot.id] ?? []).map(fromSaved));
    setCallRemoved([]);
    setCallError(null);
    setCallDone(null);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  async function saveCall() {
    if (!profile) return;
    if (!runnerId) {
      setCallError('Pick who the call is with.');
      return;
    }
    if (callStart.getTime() < Date.now()) {
      setCallError('That time has already passed. Pick when the call is.');
      return;
    }

    setCallSaving(true);
    setCallError(null);
    setCallDone(null);

    const fields = {
      starts_at: callStart.toISOString(),
      duration_minutes: Number(callDuration),
      mode: callMode,
      location: callWhere.trim() || null,
      notes: callNote.trim() || null,
      booked_for: runnerId,
    };
    let slotId: string | null = editing?.id ?? null;
    let saveError: { message: string } | null = null;
    if (editing) {
      ({ error: saveError } = await supabase.from('meeting_slots').update(fields).eq('id', editing.id));
    } else {
      const { data: created, error: insertError } = await supabase
        .from('meeting_slots')
        .insert({
          ...fields,
          created_by: profile.id,
          booked_by: profile.id,
          booked_at: new Date().toISOString(),
          set_by_coach: true,
        })
        .select('id')
        .single();
      saveError = insertError;
      slotId = (created as { id: string } | null)?.id ?? null;
    }

    if (saveError) {
      setCallSaving(false);
      setCallError(saveError.message);
      return;
    }
    const sharedProblem = slotId ? await commitShared(slotId, callItems, callRemoved) : null;
    setCallSaving(false);

    const who = firstName(names[runnerId] ?? runners.find((r) => r.id === runnerId)?.full_name) || 'their';
    setCallDone(
      editing
        ? `Saved. ${who}’s Home screen shows the new details.`
        : `Added. It’s on ${who}’s Home screen now.`
    );
    resetCall();
    setCallError(sharedProblem);
    await load();
  }

  async function create() {
    if (!profile) return;

    setSaving(true);
    setError(null);

    const { data: created, error: insertError } = await supabase
      .from('meeting_slots')
      .insert({
        starts_at: startsAt.toISOString(),
        duration_minutes: Number(duration),
        mode,
        location: location.trim() || null,
        notes: notes.trim() || null,
        created_by: profile.id,
      })
      .select('id')
      .single();

    if (insertError) {
      setSaving(false);
      setError(insertError.message);
      return;
    }
    const slotId = (created as { id: string } | null)?.id;
    const sharedProblem = slotId ? await commitShared(slotId, openItems, []) : null;
    setSaving(false);
    setError(sharedProblem);
    if (!sharedProblem) flashPosted();

    setNotes('');
    setOpenItems([]);
    // Nudge the next slot an hour on, since times are usually added in a run.
    setStartsAt(new Date(startsAt.getTime() + 60 * 60 * 1000));
    await load();
  }

  /** Ticks a meeting off, or back on. The list updates first; a failure puts it back. */
  async function toggleDone(slot: MeetingSlot) {
    const doneAt = slot.done_at ? null : new Date().toISOString();
    setCheckError(null);
    if (doneAt && editing?.id === slot.id) resetCall();
    setSlots((all) => all.map((s) => (s.id === slot.id ? { ...s, done_at: doneAt } : s)));

    const { error: updateError } = await supabase
      .from('meeting_slots')
      .update({ done_at: doneAt })
      .eq('id', slot.id);
    if (updateError) {
      setSlots((all) => all.map((s) => (s.id === slot.id ? { ...s, done_at: slot.done_at } : s)));
      setCheckError(`That did not save. ${updateError.message}`);
    }
  }

  async function confirmDelete(slot: MeetingSlot) {
    const booked = Boolean(slot.booked_for);
    const name = names[slot.booked_for ?? ''];
    const ok = await confirmDestructive(
      slot.set_by_coach ? 'Remove this call?' : booked ? 'Delete this booked meeting?' : 'Delete this time?',
      slot.set_by_coach
        ? `It comes off ${firstName(name) || 'their'}’s Home screen. They are not told automatically.`
        : booked
          ? `${name ?? 'A family'} has this booked. They will not be told automatically.`
          : formatDayHeading(slot.starts_at)
    );
    if (!ok) return;

    await supabase.from('meeting_slots').delete().eq('id', slot.id);
    if (editing?.id === slot.id) resetCall();
    await load();
  }

  const now = Date.now();
  const gone = (slot: MeetingSlot) => new Date(slot.starts_at).getTime() < now;
  const active = slots.filter((slot) => !slot.done_at);
  const booked = active.filter((slot) => slot.booked_for !== null);
  const open = active.filter((slot) => slot.booked_for === null);
  const done = slots
    .filter((slot) => slot.done_at)
    .sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? ''));
  const clients = runners.filter((runner) => runner.role === 'private_client').length;

  /** A meeting's links and PDFs on the list: to open, or to change in place. */
  function renderShared(slot: MeetingSlot) {
    const items = shared[slot.id] ?? [];
    if (sharingId !== slot.id) return <SharedList items={items} />;
    return (
      <View style={styles.sharing}>
        <SharedEditor
          items={items.map(fromSaved)}
          onAdd={(item) => shareNow(slot.id, item)}
          onRemove={(key) => unshareNow(slot.id, key)}
        />
      </View>
    );
  }

  function shareToggle(slot: MeetingSlot) {
    const editingShared = sharingId === slot.id;
    const count = shared[slot.id]?.length ?? 0;
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => setSharingId(editingShared ? null : slot.id)}
        style={({ pressed }) => [styles.rowAction, pressed && styles.pressed]}
      >
        <Ionicons name={editingShared ? 'checkmark' : 'attach'} size={16} color={c.primary} />
        <Text style={styles.editText}>
          {editingShared ? 'Done' : count > 0 ? 'Links & PDFs' : 'Share a link or PDF'}
        </Text>
      </Pressable>
    );
  }

  return (
    <Screen
      inStack
      title="Meetings"
      subtitle="A call you set up shows on that runner's Home screen. Open times are for any family to claim."
      onRefresh={load}
      avoidKeyboard
      scrollRef={scrollRef}
    >
      {requests.length > 0 ? (
        <>
          <SectionHeader title={`Asked for a time (${requests.length})`} />
          {requests.map((request) => {
            const runner = names[request.athlete_id] ?? 'A runner';
            const asker =
              request.requested_by && request.requested_by !== request.athlete_id
                ? names[request.requested_by]
                : null;
            return (
              <Card key={request.id} accent="primary">
                <View style={styles.head}>
                  <View style={styles.headText}>
                    <Text style={styles.day}>Asked {formatRelative(request.created_at)}</Text>
                    <Text style={styles.requestName}>{runner}</Text>
                  </View>
                  <Ionicons name="hand-left-outline" size={20} color={c.warning} />
                </View>
                {asker ? <Text style={styles.cardHint}>From {asker}</Text> : null}
                <Text style={styles.requestText}>&ldquo;{request.message}&rdquo;</Text>
                <View style={styles.rowActions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setUpFromRequest(request)}
                    style={({ pressed }) => [styles.rowAction, pressed && styles.pressed]}
                  >
                    <Ionicons name="call-outline" size={16} color={c.primary} />
                    <Text style={styles.editText}>Set up a call</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Mark ${firstName(runner)}'s request handled`}
                    onPress={() => void markHandled(request)}
                    style={({ pressed }) => [styles.rowAction, pressed && styles.pressed]}
                  >
                    <Ionicons name="checkmark-done" size={16} color={c.primary} />
                    <Text style={styles.editText}>Mark handled</Text>
                  </Pressable>
                </View>
              </Card>
            );
          })}
        </>
      ) : null}

      <SegmentedControl options={FORMS} value={form} onChange={setForm} />

      {form === 'call' ? (
        <Card accent="primary">
          <Text style={styles.cardTitle}>{editing ? 'Change this call' : 'Add a call you set up'}</Text>
          <Text style={styles.cardHint}>
            For a call you arranged by text. It shows on their Home screen, and on their
            parents&rsquo; too.
          </Text>
          <View style={styles.fields}>
            {runnerOptions.length > 0 ? (
              <ChipSelect
                label="Who"
                options={runnerOptions}
                value={runnerId}
                onChange={(id) => {
                  setRunnerId(id);
                  setCallDone(null);
                }}
                required
              />
            ) : (
              <Text style={styles.cardHint}>
                {loading ? 'Loading runners…' : 'No one-on-one clients yet.'}
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => setShowClinic((shown) => !shown)}
              hitSlop={6}
              style={({ pressed }) => [styles.link, pressed && styles.pressed]}
            >
              <Ionicons name={showClinic ? 'remove-circle-outline' : 'add-circle-outline'} size={16} color={c.primary} />
              <Text style={styles.linkText}>
                {showClinic
                  ? 'Only show one-on-one clients'
                  : clients === runners.length
                    ? 'Show clinic athletes too'
                    : `Show clinic athletes too (${runners.length - clients})`}
              </Text>
            </Pressable>
            <DateTimeField label="When" value={callStart} onChange={setCallStart} />
            <ChipSelect label="How long" options={DURATIONS} value={callDuration} onChange={setCallDuration} />
            <ChipSelect label="How" options={MODES} value={callMode} onChange={setCallMode} />
            <TextField
              label={callMode === 'video' ? 'Link' : callMode === 'phone' ? 'Who calls who' : 'Where'}
              value={callWhere}
              onChangeText={setCallWhere}
              placeholder={WHERE_PLACEHOLDER[callMode]}
              hint="Optional"
            />
            <TextField
              label="Note for them"
              value={callNote}
              onChangeText={setCallNote}
              placeholder="We'll go over your race plan for Saturday."
              hint="Optional. They see this under the time."
              multiline
            />
            <SharedEditor
              items={callItems}
              onAdd={async (item) => {
                setCallItems((all) => [...all, toDraft(item)]);
                return null;
              }}
              onRemove={async (key) => {
                const item = callItems.find((entry) => entry.key === key);
                if (item?.saved) setCallRemoved((all) => [...all, item.saved!]);
                setCallItems((all) => all.filter((entry) => entry.key !== key));
                return null;
              }}
            />
          </View>

          {callError ? <Text style={styles.error}>{callError}</Text> : null}
          {callDone ? <Text style={styles.done}>{callDone}</Text> : null}

          <Button
            label={editing ? 'Save changes' : 'Add to their Home screen'}
            full
            loading={callSaving}
            onPress={saveCall}
            style={styles.submit}
          />
          {editing ? (
            <Button label="Cancel" variant="secondary" full onPress={resetCall} style={styles.secondary} />
          ) : null}
        </Card>
      ) : (
        <Card accent="primary">
          <Text style={styles.cardTitle}>Open a time</Text>
          <Text style={styles.cardHint}>Any family can claim an open time from their app.</Text>
          <View style={styles.fields}>
            <DateTimeField label="When" value={startsAt} onChange={setStartsAt} />
            <ChipSelect label="How long" options={DURATIONS} value={duration} onChange={setDuration} />
            <ChipSelect label="Where" options={MODES} value={mode} onChange={setMode} />
            <TextField
              label="Location or link"
              value={location}
              onChangeText={setLocation}
              placeholder={mode === 'video' ? 'Video link' : 'Jemison Trail parking lot'}
            />
            <TextField
              label="Notes"
              value={notes}
              onChangeText={setNotes}
              placeholder="Good for goal setting before the season."
              multiline
            />
            <SharedEditor
              items={openItems}
              onAdd={async (item) => {
                setOpenItems((all) => [...all, toDraft(item)]);
                return null;
              }}
              onRemove={async (key) => {
                setOpenItems((all) => all.filter((entry) => entry.key !== key));
                return null;
              }}
            />
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Button
            label="Post this time"
            full
            loading={saving}
            done={posted}
            doneLabel="Posted"
            onPress={create}
            style={styles.submit}
          />
        </Card>
      )}

      {loading ? (
        <LoadingState />
      ) : (
        <>
          <Text style={styles.checkHint}>
            Tick the box when you are done with a meeting. It comes off this list and out of the
            family&rsquo;s app.
          </Text>
          {checkError ? <Text style={styles.error}>{checkError}</Text> : null}

          <SectionHeader title={`Booked (${booked.length})`} />
          {booked.length === 0 ? (
            <EmptyState icon="calendar-outline" message="Nothing booked yet." />
          ) : (
            booked.map((slot) => (
              <Card key={slot.id} accent="primary">
                <View style={styles.head}>
                  <CheckBox
                    checked={false}
                    onPress={() => void toggleDone(slot)}
                    label={`Check off ${names[slot.booked_for!] ?? 'this meeting'}, ${formatDayHeading(slot.starts_at)}`}
                  />
                  <View style={styles.headText}>
                    <Text style={styles.day}>{formatDayHeading(slot.starts_at)}</Text>
                    <Text style={styles.time}>{formatTime(slot.starts_at)}</Text>
                  </View>
                  {gone(slot) ? (
                    <Badge label="Past" tone="warning" />
                  ) : (
                    <Badge label={`${slot.duration_minutes} min`} tone="primary" />
                  )}
                </View>

                <Text style={styles.who}>{names[slot.booked_for!] ?? 'A clinic family'}</Text>
                <Text style={styles.meta}>
                  {MEETING_MODE_LABELS[slot.mode]}
                  {slot.location ? ` · ${slot.location}` : ''}
                  {slot.set_by_coach ? ' · You set this up' : ' · They booked it'}
                </Text>
                {slot.set_by_coach && slot.notes ? <Text style={styles.note}>{slot.notes}</Text> : null}
                {slot.topic ? <Text style={styles.topic}>&ldquo;{slot.topic}&rdquo;</Text> : null}
                {renderShared(slot)}

                <View style={styles.rowActions}>
                  {shareToggle(slot)}
                  {slot.set_by_coach ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => startEditing(slot)}
                      style={({ pressed }) => [styles.rowAction, pressed && styles.pressed]}
                    >
                      <Ionicons name="create-outline" size={16} color={c.primary} />
                      <Text style={styles.editText}>Change</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void confirmDelete(slot)}
                    style={({ pressed }) => [styles.rowAction, pressed && styles.pressed]}
                  >
                    <Ionicons name="trash-outline" size={16} color={c.danger} />
                    <Text style={styles.rowActionText}>{slot.set_by_coach ? 'Remove' : 'Delete'}</Text>
                  </Pressable>
                </View>
              </Card>
            ))
          )}

          <SectionHeader title={`Open (${open.length})`} />
          {open.length === 0 ? (
            <EmptyState icon="time-outline" message="No open times posted. Use Open a time above." />
          ) : (
            open.map((slot) => (
              <Card key={slot.id}>
                <View style={styles.head}>
                  <CheckBox
                    checked={false}
                    onPress={() => void toggleDone(slot)}
                    label={`Check off the open time ${formatDayHeading(slot.starts_at)}`}
                  />
                  <View style={styles.headText}>
                    <Text style={styles.day}>{formatDayHeading(slot.starts_at)}</Text>
                    <Text style={styles.time}>{formatTime(slot.starts_at)}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Delete this time"
                    onPress={() => void confirmDelete(slot)}
                    hitSlop={8}
                  >
                    <Ionicons name="trash-outline" size={17} color={c.danger} />
                  </Pressable>
                </View>
                <Text style={styles.meta}>
                  {MEETING_MODE_LABELS[slot.mode]}
                  {slot.location ? ` · ${slot.location}` : ''} · {slot.duration_minutes} min
                </Text>
                {gone(slot) ? <Text style={styles.pastNote}>This time went by with nobody booked.</Text> : null}
                {renderShared(slot)}
                <View style={styles.rowActions}>{shareToggle(slot)}</View>
              </Card>
            ))
          )}

          {done.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setShowDone((shown) => !shown)}
              style={({ pressed }) => [styles.doneToggle, pressed && styles.pressed]}
            >
              <Ionicons name={showDone ? 'chevron-up' : 'chevron-down'} size={16} color={c.textMuted} />
              <Text style={styles.doneToggleText}>
                {showDone ? 'Hide checked off' : `Show checked off (${done.length})`}
              </Text>
            </Pressable>
          ) : null}

          {showDone
            ? done.map((slot) => (
                <View key={slot.id} style={styles.doneRow}>
                  <CheckBox
                    checked
                    onPress={() => void toggleDone(slot)}
                    label={`Uncheck ${formatDayHeading(slot.starts_at)} and put it back on the list`}
                  />
                  <View style={styles.headText}>
                    <Text style={styles.doneWhen}>
                      {formatDayHeading(slot.starts_at)} · {formatTime(slot.starts_at)}
                    </Text>
                    <Text style={styles.meta}>
                      {slot.booked_for ? (names[slot.booked_for] ?? 'A clinic family') : 'Open time'} ·{' '}
                      {MEETING_MODE_LABELS[slot.mode]}
                    </Text>
                  </View>
                </View>
              ))
            : null}
        </>
      )}
    </Screen>
  );
}

function CheckBox({ checked, onPress, label }: { checked: boolean; onPress: () => void; label: string }) {

  const c = useTheme();

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      hitSlop={10}
      onPress={onPress}
      style={({ pressed }) => pressed && { opacity: 0.6 }}
    >
      <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={28} color={checked ? c.success : c.textMuted} />
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
  checkHint: { ...type.caption, color: c.textMuted, lineHeight: 18 },
  pastNote: { ...type.caption, color: c.warning, marginTop: spacing.xs },
  doneToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
  },
  doneToggleText: { ...type.label, color: c.textMuted },
  doneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    opacity: 0.75,
  },
  doneWhen: { ...type.bodyStrong, color: c.textMuted, textDecorationLine: 'line-through' },
  cardTitle: { ...type.heading, color: c.text },
  requestName: { ...type.heading, color: c.text, marginTop: 2 },
  requestText: { ...type.body, color: c.text, fontStyle: 'italic', marginTop: spacing.sm },
  cardHint: { ...type.caption, color: c.textMuted, marginTop: spacing.xs, lineHeight: 18 },
  fields: { gap: spacing.lg, marginTop: spacing.lg },
  link: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: -spacing.sm },
  linkText: { ...type.label, color: c.primary },
  submit: { marginTop: spacing.lg },
  secondary: { marginTop: spacing.sm },
  error: { ...type.caption, color: c.danger, marginTop: spacing.md },
  done: { ...type.caption, color: c.success, fontWeight: '700', marginTop: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  headText: { flex: 1 },
  day: { ...type.overline, color: c.textFaint },
  time: { ...type.title, color: c.primary, marginTop: 2 },
  who: { ...type.bodyStrong, color: c.text, marginTop: spacing.sm },
  meta: { ...type.caption, color: c.textMuted, marginTop: spacing.xs },
  note: { ...type.body, color: c.textMuted, marginTop: spacing.sm },
  topic: { ...type.body, color: c.textMuted, fontStyle: 'italic', marginTop: spacing.sm },
  rowActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.xl,
    rowGap: spacing.md,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  rowAction: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  sharing: { marginTop: spacing.md },
  editText: { ...type.label, color: c.primary },
  rowActionText: { ...type.label, color: c.danger },
  pressed: { opacity: 0.7 },
});
