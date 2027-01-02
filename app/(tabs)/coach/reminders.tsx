import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Badge } from '../../../components/Badge';
import { Button } from '../../../components/Button';
import { Card } from '../../../components/Card';
import { ChipSelect, TextField } from '../../../components/Field';
import { EmptyState, LoadingState, Screen, SectionHeader } from '../../../components/Screen';
import { useAuth } from '../../../lib/auth';
import { confirmAction } from '../../../lib/confirm';
import { firstName, formatRelative } from '../../../lib/format';
import {
  REMINDER_GROUPS,
  REMINDER_MAX,
  describeReminder,
  fitReach,
  phonesLabel,
  reachOptions,
  reminderArgs,
  type CoachReminder,
  type ReminderGroup,
  type ReminderReach,
} from '../../../lib/reminders';
import { isSupabaseConfigured, supabase } from '../../../lib/supabase';
import { isCoach } from '../../../lib/types';
import { useDoneFlash } from '../../../lib/useDoneFlash';
import { radius, spacing, type, type Palette } from '../../../lib/theme';
import { useTheme, useThemedStyles } from '../../../lib/appearance';

type Person = { id: string; full_name: string; role: string };

/** Past this many runners the picker gets a search box. */
const SEARCH_FROM = 8;

export default function CoachReminders() {
  const c = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { role, profile } = useAuth();

  const [body, setBody] = useState('');
  const [group, setGroup] = useState<ReminderGroup>('everyone');
  const [reach, setReach] = useState<ReminderReach>('both');
  const [picked, setPicked] = useState<string[]>([]);
  const [search, setSearch] = useState('');

  const [people, setPeople] = useState<Person[]>([]);
  const [sent, setSent] = useState<CoachReminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [phones, setPhones] = useState<number | null>(null);
  const [countFailed, setCountFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const [done, flashDone] = useDoneFlash(2200);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured || !isCoach(role)) {
      setLoading(false);
      return;
    }
    const [{ data: rows }, { data: history }] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, role')
        .in('role', ['athlete', 'private_client', 'admin', 'coach'])
        .order('full_name'),
      supabase
        .from('coach_reminders')
        .select('id, sent_by, body, audience, athlete_ids, reach, recipients, created_at')
        .order('created_at', { ascending: false })
        .limit(30),
    ]);
    setPeople((rows as Person[] | null) ?? []);
    setSent((history as CoachReminder[] | null) ?? []);
    setLoading(false);
  }, [role]);

  useEffect(() => {
    void load();
  }, [load]);

  const runners = useMemo(
    () => people.filter((person) => person.role === 'athlete' || person.role === 'private_client'),
    [people]
  );
  const names = useMemo(
    () => Object.fromEntries(people.map((person) => [person.id, person.full_name])),
    [people]
  );

  const shownRunners = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query ? runners.filter((runner) => runner.full_name.toLowerCase().includes(query)) : runners;
  }, [runners, search]);

  const effectiveReach = fitReach(group, reach);
  const needsPick = group === 'picked' && picked.length === 0;

  // The phone count, asked of the database so it matches what a send does.
  // Only the latest answer counts if the coach changes the choice mid-way.
  const asked = useRef(0);
  useEffect(() => {
    if (!isSupabaseConfigured || !isCoach(role) || needsPick) {
      setPhones(null);
      setCountFailed(false);
      return;
    }
    const ask = ++asked.current;
    setCountFailed(false);
    void supabase
      .rpc('reminder_reach', reminderArgs(group, picked, effectiveReach))
      .then(({ data, error: reachError }) => {
        if (ask !== asked.current) return;
        setPhones(reachError ? null : ((data as number | null) ?? 0));
        setCountFailed(Boolean(reachError));
      });
  }, [role, group, picked, effectiveReach, needsPick]);

  function togglePicked(id: string) {
    setPicked((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
  }

  async function send() {
    const text = body.trim();
    setNotice(null);
    if (!text) {
      setError('Write the reminder first.');
      return;
    }
    if (needsPick) {
      setError('Pick at least one runner.');
      return;
    }
    setError(null);

    const goesTo = phones === null ? 'the phones you chose' : phonesLabel(phones);
    const confirmed = await confirmAction(
      'Send this reminder?',
      `“${text}”\n\nIt goes to ${goesTo} now, and cannot be taken back.`,
      'Send'
    );
    if (!confirmed) return;

    setSending(true);
    const { data, error: sendError } = await supabase.rpc('send_reminder', {
      p_body: text,
      ...reminderArgs(group, picked, effectiveReach),
    });
    setSending(false);
    if (sendError) {
      setError(sendError.message);
      return;
    }

    const row = data as CoachReminder | null;
    flashDone();
    setNotice(row ? `Sent to ${phonesLabel(row.recipients)}.` : 'Sent.');
    setBody('');
    await load();
  }

  if (!isCoach(role)) {
    return (
      <Screen inStack>
        <EmptyState icon="lock-closed-outline" message="Reminders are for clinic staff only." />
      </Screen>
    );
  }

  if (!isSupabaseConfigured) {
    return (
      <Screen inStack>
        <EmptyState
          icon="notifications-outline"
          message="Reminders go out once the clinic's database is connected."
        />
      </Screen>
    );
  }

  const options = reachOptions(group);

  return (
    <Screen
      inStack
      title="Send a reminder"
      subtitle="A quick notification straight to phones. It isn't posted in the app like an announcement."
      onRefresh={load}
      avoidKeyboard
    >
      <Card accent="primary">
        <View style={styles.fields}>
          <TextField
            label="Reminder"
            value={body}
            onChangeText={(next) => {
              setBody(next);
              setNotice(null);
            }}
            placeholder="Bring water and a hat tomorrow. It's going to be hot."
            hint={`${body.trim().length} of ${REMINDER_MAX} characters. Phones show it from “Coach ${firstName(
              profile?.full_name
            )}”.`}
            multiline
            required
            maxLength={REMINDER_MAX}
          />

          <ChipSelect
            label="Who gets it"
            options={REMINDER_GROUPS}
            value={group}
            onChange={(next) => {
              setGroup(next);
              setReach(fitReach(next, reach));
              setError(null);
            }}
          />

          {options.length > 0 ? (
            <ChipSelect
              label="Send to"
              options={options}
              value={effectiveReach}
              onChange={setReach}
              hint={
                group === 'picked'
                  ? 'Their parents always get it too, so no runner gets a message alone.'
                  : undefined
              }
            />
          ) : null}

          {group === 'picked' ? (
            <View style={styles.picker}>
              <View style={styles.pickerHead}>
                <Text style={styles.pickerLabel}>
                  {picked.length === 0 ? 'Tap the runners it is for' : `${picked.length} picked`}
                </Text>
                {picked.length > 0 ? (
                  <Pressable accessibilityRole="button" onPress={() => setPicked([])} hitSlop={8}>
                    <Text style={styles.clear}>Clear</Text>
                  </Pressable>
                ) : null}
              </View>
              {runners.length > SEARCH_FROM ? (
                <TextField
                  label="Find a runner"
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Type a name"
                  autoCapitalize="words"
                />
              ) : null}
              <View style={styles.list}>
                {shownRunners.length === 0 ? (
                  <Text style={styles.none}>
                    {runners.length === 0 ? 'No runners on the roster yet.' : 'No runner by that name.'}
                  </Text>
                ) : (
                  shownRunners.map((runner) => {
                    const on = picked.includes(runner.id);
                    return (
                      <Pressable
                        key={runner.id}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on }}
                        accessibilityLabel={runner.full_name}
                        onPress={() => togglePicked(runner.id)}
                        style={({ pressed }) => [styles.row, on && styles.rowOn, pressed && styles.pressed]}
                      >
                        <Ionicons
                          name={on ? 'checkbox' : 'square-outline'}
                          size={22}
                          color={on ? c.primary : c.textFaint}
                        />
                        <Text style={styles.rowName} numberOfLines={1}>
                          {runner.full_name}
                        </Text>
                        {runner.role === 'private_client' ? <Badge label="One-on-one" tone="primary" /> : null}
                      </Pressable>
                    );
                  })
                )}
              </View>
            </View>
          ) : null}
        </View>

        <View style={styles.reach}>
          <Ionicons name="phone-portrait-outline" size={16} color={c.textMuted} />
          <Text style={styles.reachText}>
            {needsPick
              ? 'Pick runners to see how many phones it reaches.'
              : countFailed
                ? 'Could not count the phones just now. Pull down to try again.'
                : phones === null
                ? 'Counting phones…'
                : `Goes to ${phonesLabel(phones)}. People with notifications or coach reminders off won't get it.`}
          </Text>
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}

        <Button
          label="Send reminder"
          icon="paper-plane"
          loading={sending}
          done={done}
          doneLabel="Sent"
          disabled={sending || phones === 0}
          onPress={() => void send()}
          full
          style={styles.send}
        />
      </Card>

      <SectionHeader title="Sent" />
      {loading ? (
        <LoadingState />
      ) : sent.length === 0 ? (
        <EmptyState icon="paper-plane-outline" message="No reminders sent yet." />
      ) : (
        sent.map((reminder) => (
          <Card key={reminder.id}>
            <Text style={styles.sentBody}>{reminder.body}</Text>
            <Text style={styles.sentMeta}>
              {`Coach ${firstName(names[reminder.sent_by ?? ''] ?? '')}`.trim()} · {formatRelative(reminder.created_at)}
            </Text>
            <Text style={styles.sentMeta}>{describeReminder(reminder, names)}</Text>
          </Card>
        ))
      )}
    </Screen>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    fields: { gap: spacing.lg },
    picker: { gap: spacing.md },
    pickerHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    pickerLabel: { ...type.label, color: c.text },
    clear: { ...type.label, color: c.primary },
    list: {
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.md,
      overflow: 'hidden',
    },
    none: { ...type.caption, color: c.textMuted, padding: spacing.lg },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    rowOn: { backgroundColor: c.primaryTint },
    rowName: { ...type.body, color: c.text, flex: 1 },
    pressed: { opacity: 0.7 },
    reach: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg, alignItems: 'flex-start' },
    reachText: { ...type.caption, color: c.textMuted, flex: 1, lineHeight: 18 },
    error: { ...type.caption, color: c.danger, marginTop: spacing.md },
    notice: { ...type.caption, color: c.success, marginTop: spacing.md },
    send: { marginTop: spacing.lg },
    sentBody: { ...type.body, color: c.text },
    sentMeta: { ...type.caption, color: c.textMuted, marginTop: spacing.xs },
  });
