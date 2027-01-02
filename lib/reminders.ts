/**
 * Coach reminders (0045): a quick push to phones, not an announcement. The
 * rules for who hears one live in the database; this is the vocabulary the
 * screen shows and the arguments it sends.
 */

import type { Audience } from './types';

/** A group, or runners picked by name. */
export type ReminderGroup = Audience | 'picked';

/** Runners and parents, parents only, or runners only (groups only). */
export type ReminderReach = 'both' | 'parents' | 'runners';

export const REMINDER_MAX = 240;

export const REMINDER_GROUPS: { value: ReminderGroup; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'clinic', label: 'Clinic' },
  { value: 'private', label: 'One-on-one' },
  { value: 'coaches', label: 'Coaches' },
  { value: 'picked', label: 'Pick runners' },
];

const REACH_LABELS: Record<ReminderReach, string> = {
  both: 'Runners and parents',
  parents: 'Parents only',
  runners: 'Runners only',
};

/**
 * The runners-or-parents choice for a group. Coaches have none; picked
 * runners cannot be sent to alone, so a coach never messages one minor
 * privately.
 */
export function reachOptions(group: ReminderGroup): { value: ReminderReach; label: string }[] {
  if (group === 'coaches') return [];
  const values: ReminderReach[] = group === 'picked' ? ['both', 'parents'] : ['both', 'parents', 'runners'];
  return values.map((value) => ({ value, label: REACH_LABELS[value] }));
}

/** A choice that no longer fits the group falls back to both. */
export function fitReach(group: ReminderGroup, reach: ReminderReach): ReminderReach {
  return reachOptions(group).some((option) => option.value === reach) ? reach : 'both';
}

/** The arguments reminder_reach() and send_reminder() take. */
export function reminderArgs(group: ReminderGroup, picked: string[], reach: ReminderReach) {
  return group === 'picked'
    ? { p_audience: null, p_athletes: picked, p_reach: fitReach(group, reach) }
    : { p_audience: group, p_athletes: null, p_reach: fitReach(group, reach) };
}

export type CoachReminder = {
  id: string;
  sent_by: string | null;
  body: string;
  audience: Audience | null;
  athlete_ids: string[] | null;
  reach: ReminderReach;
  recipients: number;
  created_at: string;
};

export const phonesLabel = (count: number): string => `${count} ${count === 1 ? 'phone' : 'phones'}`;

/** "Clinic · Parents only · 12 phones", or "Ari Shaw and Bo Lane · … ". */
export function describeReminder(reminder: CoachReminder, names: Record<string, string>): string {
  let who: string;
  if (reminder.athlete_ids && reminder.athlete_ids.length > 0) {
    const listed = reminder.athlete_ids.map((id) => names[id] ?? 'a runner who has left');
    who =
      listed.length <= 2
        ? listed.join(' and ')
        : `${listed.slice(0, 2).join(', ')} and ${listed.length - 2} more`;
  } else {
    who = REMINDER_GROUPS.find((group) => group.value === reminder.audience)?.label ?? 'Everyone';
  }
  const parts = [who];
  if (reminder.audience !== 'coaches') parts.push(REACH_LABELS[reminder.reach]);
  parts.push(phonesLabel(reminder.recipients));
  return parts.join(' · ');
}
