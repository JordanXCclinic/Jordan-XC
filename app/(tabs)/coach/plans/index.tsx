import { useCallback, useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../../../../components/Button';
import { Card, ListRow } from '../../../../components/Card';
import { ChipSelect, TextField } from '../../../../components/Field';
import { EmptyState, LoadingState, Screen, SectionHeader } from '../../../../components/Screen';
import { useAuth } from '../../../../lib/auth';
import { nextWeekStatus, planCheck, runsPerPlan, thisWeekStatus, type NextWeekStatus } from '../../../../lib/planStatus';
import { localDateKey } from '../../../../lib/format';
import { mondayOf } from '../../../../lib/training';
import { isSupabaseConfigured, supabase } from '../../../../lib/supabase';
import { AUDIENCE_LABELS,
  TRAINING_PLAN_COLUMNS,
  type Audience,
  type TrainingPlan,
} from '../../../../lib/types';
import { spacing, type, type Palette } from '../../../../lib/theme';
import { useTheme, useThemedStyles } from '../../../../lib/appearance';

const AUDIENCES: { value: Audience; label: string }[] = [
  { value: 'clinic', label: AUDIENCE_LABELS.clinic },
  { value: 'private', label: AUDIENCE_LABELS.private },
  { value: 'everyone', label: AUDIENCE_LABELS.everyone },
];

type PlanRow = TrainingPlan & {
  starts_on: string | null;
  workouts: { week_number: number; day_of_week: number }[];
  plan_assignments: { athlete_id: string }[];
};

/** "Next week ready", "This week not written", "Next week: 5 of 7 days", and how it looks. */
function describe(
  status: NextWeekStatus,
  which: 'Next week' | 'This week'
): { text: string; tone: 'ready' | 'partial' | 'empty' | 'none' } {
  if (status.kind === 'no-start') return { text: 'No start date yet', tone: 'none' };
  if (status.kind === 'later') return { text: `Starts after ${which.toLowerCase()}`, tone: 'none' };
  if (status.state === 'ready') return { text: `${which} ready`, tone: 'ready' };
  if (status.state === 'empty') return { text: `${which} not written`, tone: 'empty' };
  return { text: `${which}: ${status.filled} of 7 days`, tone: 'partial' };
}

export default function CoachPlans() {

  const c = useTheme();

  const styles = useThemedStyles(makeStyles);

  const { profile } = useAuth();
  const [plans, setPlans] = useState<PlanRow[]>([]);
  /** Runs each plan's runners logged this week, Monday to Sunday. */
  const [runs, setRuns] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [audience, setAudience] = useState<Audience>('clinic');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    // The embedded rows save round trips per plan on this list.
    const { data } = await supabase
      .from('training_plans')
      .select(`${TRAINING_PLAN_COLUMNS}, starts_on, workouts(week_number, day_of_week), plan_assignments(athlete_id)`)
      .order('created_at', { ascending: false })
      .limit(40);
    const rows = (data as PlanRow[] | null) ?? [];
    setPlans(rows);

    // This week's runs by everyone on any of these plans, in one query.
    const athletes = [...new Set(rows.flatMap((plan) => plan.plan_assignments.map((a) => a.athlete_id)))];
    if (athletes.length > 0) {
      const monday = mondayOf(new Date());
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      const { data: logs } = await supabase
        .from('workout_logs')
        .select('athlete_id')
        .in('athlete_id', athletes)
        .gte('logged_on', localDateKey(monday))
        .lte('logged_on', localDateKey(sunday))
        .limit(5000);
      setRuns(
        runsPerPlan(
          rows.map((plan) => ({ id: plan.id, athleteIds: plan.plan_assignments.map((a) => a.athlete_id) })),
          (logs as { athlete_id: string }[] | null) ?? []
        )
      );
    } else {
      setRuns({});
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function create() {
    if (!profile) return;
    if (!name.trim()) {
      setError('Give the plan a name.');
      return;
    }

    setSaving(true);
    setError(null);

    const { data, error: insertError } = await supabase
      .from('training_plans')
      .insert({
        name: name.trim(),
        description: description.trim() || null,
        audience,
        created_by: profile.id,
      })
      .select('id')
      .single();

    setSaving(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }

    setName('');
    setDescription('');
    // Straight into the new plan: the next thing to do is write week one.
    if (data?.id) router.push(`/(tabs)/coach/plans/${data.id}`);
  }

  // Saturday and Sunday: every plan's mark for next week. Monday to Friday: the
  // week under way, with only the green check on plans that have it all written.
  const check = planCheck();
  const which = check.week === 'next' ? 'Next week' : 'This week';
  const statusOf = check.week === 'next' ? nextWeekStatus : thisWeekStatus;
  // Only plans someone is on: an unassigned plan has nobody waiting on it.
  const statuses = plans.map((plan) => ({
    plan,
    assigned: new Set(plan.plan_assignments.map((a) => a.athlete_id)).size,
    status: describe(statusOf(plan.starts_on, plan.workouts), which),
  }));
  const active = statuses.filter((row) => row.assigned > 0 && row.status.tone !== 'none');
  const needWork = active.filter((row) => row.status.tone !== 'ready').length;

  return (
    <Screen
      inStack
      title="Training plans"
      subtitle="Write a plan once, then assign it to the athletes it fits."
      onRefresh={load}
      avoidKeyboard
    >
      <Card accent="primary">
        <Text style={styles.cardTitle}>New plan</Text>
        <View style={styles.fields}>
          <TextField
            label="Name"
            value={name}
            onChangeText={setName}
            placeholder="Summer base — high school"
            required
          />
          <TextField
            label="Description"
            value={description}
            onChangeText={setDescription}
            placeholder="Eight weeks of aerobic base with two quality days a week."
            multiline
          />
          <ChipSelect label="Who it is for" options={AUDIENCES} value={audience} onChange={setAudience} />
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Button label="Create plan" full loading={saving} onPress={create} style={styles.submit} />
      </Card>

      <SectionHeader title="Plans" />
      {check.marks === 'all' && active.length > 0 ? (
        <Text style={[styles.summary, needWork > 0 ? styles.summaryWarn : styles.summaryOk]}>
          {needWork === 0
            ? 'Next week is written for every plan with runners on it.'
            : `${needWork} ${needWork === 1 ? 'plan needs' : 'plans need'} next week written.`}
        </Text>
      ) : null}

      {loading ? (
        <LoadingState />
      ) : plans.length === 0 ? (
        <EmptyState icon="barbell-outline" message="No plans yet. Create one above." />
      ) : (
        statuses.map(({ plan, assigned, status }) => {
          // Weekdays show only the green check; nothing is marked red or orange.
          const showStatus = assigned > 0 && (check.marks === 'all' || status.tone === 'ready');
          const logged = runs[plan.id] ?? 0;
          const runsText = `${logged} ${logged === 1 ? 'run' : 'runs'} logged this week`;
          return (
            <ListRow
              key={plan.id}
              icon="barbell"
              title={plan.name}
              subtitle={
                assigned === 0
                  ? 'Nobody assigned yet'
                  : check.marks === 'all'
                    ? `${status.text} · ${logged} ${logged === 1 ? 'run' : 'runs'} this week`
                    : runsText
              }
              onPress={() => router.push(`/(tabs)/coach/plans/${plan.id}`)}
              right={
                showStatus && status.tone !== 'none' ? (
                  <Ionicons
                    accessibilityLabel={
                      status.tone === 'ready'
                        ? `${which} written`
                        : status.tone === 'empty'
                          ? `${which} not written`
                          : `${which} partly written`
                    }
                    name={
                      status.tone === 'ready'
                        ? 'checkmark-circle'
                        : status.tone === 'empty'
                          ? 'close-circle'
                          : 'ellipse-outline'
                    }
                    size={30}
                    color={
                      status.tone === 'ready' ? c.success : status.tone === 'empty' ? c.danger : c.warning
                    }
                  />
                ) : undefined
              }
            />
          );
        })
      )}
    </Screen>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
  cardTitle: { ...type.heading, color: c.text },
  fields: { gap: spacing.lg, marginTop: spacing.lg },
  submit: { marginTop: spacing.lg },
  error: { ...type.caption, color: c.danger, marginTop: spacing.md },
  summary: { ...type.bodyStrong, marginTop: -spacing.sm },
  summaryOk: { color: c.success },
  summaryWarn: { color: c.danger },
});
