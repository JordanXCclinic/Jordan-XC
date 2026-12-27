// ═══════════════════════════════════════════════════════════════════════════
//  WHAT THE NOTIFICATIONS SAY
//
//  Change the words between the quote marks. Anything in {curly brackets} is
//  filled in for you; the line above each one lists the ones it can use.
//  Leave the quote marks, commas and {brackets} as they are.
//
//  A phone shows about 40 characters of a title and about 150 of the message.
//  After a change, the function has to be deployed again before phones get the
//  new wording (see "Changing the wording" in README.md next to this file).
//
//  Announcements are not here: they send their own title and the start of
//  their text, so they say whatever the announcement says.
// ═══════════════════════════════════════════════════════════════════════════
const MESSAGES = {
  // A new practice is posted. Can use: {place}
  newPractice: {
    title: 'New practice posted',
    body: '{place}',
  },

  // A practice is changed (time, place, or cancelled). Can use: {place}
  practiceChanged: {
    title: 'Practice schedule changed',
    body: '{place}',
  },

  // A Learn session is published. Can use: {title}
  newLesson: {
    title: 'New lesson from the coaches',
    body: '{title}',
  },

  // You open new times for one-on-ones. Nothing to fill in.
  newMeetingTimes: {
    title: 'New meeting times',
    body: 'The coach opened times for one-on-ones. Book one in the app.',
  },

  // You set up a call with a runner (goes to that runner and their parents).
  // Can use: {when} like "Fri, Dec 11 at 7:00 PM", {how} like "phone call",
  // {topic} (what you typed as the topic; may be blank)
  coachSetCall: {
    title: 'Call with Coach: {when}',
    body: '{how}. {topic}',
  },

  // A runner is given a training plan. Nothing to fill in.
  newPlan: {
    title: 'New training plan',
    body: 'Your training has been updated. Tap to see this week’s workouts.',
  },

  // A workout is added or changed. Can use: {workout}, {day} like "Tuesday",
  // {week} like "5"
  workoutChanged: {
    title: 'Training updated',
    body: '{workout}, week {week}, {day}. Tap to see your plan.',
  },

  // A race is added to a plan. Can use: {meet}, {day} like "Saturday",
  // {week} like "5", {events} like "1600m, 800m"
  raceAdded: {
    title: 'Race added: {meet}',
    body: '{day}, {events}. Tap to see your heat and hip number.',
  },

  // A race on a plan is changed (events, heat, hip number). Can use the same
  // as raceAdded: {meet}, {day}, {week}, {events}
  raceChanged: {
    title: 'Race updated: {meet}',
    body: '{day}, week {week}: {events}. Tap to see your heat and hip number.',
  },
};

// Times in alerts are shown in the clinic's time zone.
const CLINIC_TIME_ZONE = 'America/Chicago';

// ═══════════════════════════════════════════════════════════════════════════

/**
 * Sends a push when a coach posts something.
 *
 * Wired up as a Supabase database webhook on INSERT and UPDATE for the tables
 * below; see supabase/functions/README.md for the exact configuration.
 *
 * It deliberately does no audience reasoning of its own. push_recipients()
 * calls the same can_see_audience() the row-level policies use, so a push can
 * never reach someone who could not open the thing it is telling them about.
 *
 * Only the database may call it. The app's public key reaches this function
 * too, and the function sends whatever a webhook payload says, so without the
 * check below anyone who took that key out of the app could send the whole
 * clinic an alert of their own. The webhooks send the service key; nothing
 * else gets past callerIsDatabase().
 */

type Audience = 'everyone' | 'clinic' | 'private' | 'coaches';

type WebhookPayload = {
  type: 'INSERT' | 'UPDATE' | 'DELETE';
  table: string;
  record: Record<string, unknown> | null;
  old_record: Record<string, unknown> | null;
};

type Recipient = { profile_id: string; push_token: string };

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

/** Compares two keys without stopping at the first difference. */
function sameKey(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

/**
 * Whether the request carries a service key, which only the database webhooks
 * hold. The usual case is the key this function is given itself. A project
 * can hold more than one service key, so any other key is put to the
 * database: push_recipients() is closed to everyone but the service role
 * (0012, 0013), and asked about a preference nobody has it lists nobody and
 * changes nothing. The app's public key and a signed-in person's token are
 * both refused there.
 */
async function callerIsDatabase(request: Request, supabaseUrl: string, serviceKey: string): Promise<boolean> {
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!token) return false;
  if (sameKey(token, serviceKey)) return true;
  const check = await fetch(`${supabaseUrl}/rest/v1/rpc/push_recipients`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: token, Authorization: `Bearer ${token}` },
    body: JSON.stringify({ p_audience: 'coaches', p_pref: 'caller_check', p_athlete: null }),
  }).catch(() => null);
  return Boolean(check?.ok);
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const HOW: Record<string, string> = { phone: 'Phone call', video: 'Video call', in_person: 'In person' };

/**
 * One of the MESSAGES above with its {fill-ins} put in. A fill-in with nothing
 * to put there (a call with no topic) is left out along with the punctuation
 * that would have hung off it.
 */
function fill(template: string, values: Record<string, string | number | null | undefined>): string {
  const filled = template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = values[name];
    return value === null || value === undefined ? '' : String(value).trim();
  });
  return filled
    .replace(/\s+([.,:;])/g, '$1')
    .replace(/([.,:;])(?:\s*[.,:;])+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s.,:;\u00b7-]+/, '')
    .replace(/[\s,:;\u00b7-]+$/, '')
    .trim();
}

function message(
  which: keyof typeof MESSAGES,
  values: Record<string, string | number | null | undefined> = {}
): { title: string; body: string } {
  const template = MESSAGES[which];
  return { title: fill(template.title, values), body: fill(template.body, values) };
}

/** "Thu, Dec 11 at 7:00 PM", in the clinic's time zone. */
function whenText(startsAt: unknown): string | null {
  const date = new Date(String(startsAt));
  if (Number.isNaN(date.getTime())) return null;
  const day = new Intl.DateTimeFormat('en-US', {
    timeZone: CLINIC_TIME_ZONE,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);
  const time = new Intl.DateTimeFormat('en-US', {
    timeZone: CLINIC_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
  return `${day} at ${time}`;
}

/** Expo accepts at most 100 messages per request. */
const BATCH_SIZE = 100;

type Message = {
  /** The SQL function that lists who hears about it, and its arguments. */
  recipients: { fn: string; args: Record<string, unknown> };
  title: string;
  body: string;
  /** Where tapping the notification should land. */
  path: string;
};

function describe(payload: WebhookPayload): Message | null {
  const row = payload.record;
  if (!row) return null;

  // Posted items go to whoever can see them: push_recipients() applies the same
  // audience rule as the row-level policies, plus the person's preference.
  const audience = (row.audience as Audience) ?? 'everyone';
  const athlete = (row.audience_athlete_id as string | null) ?? null;
  const posted = (pref: string) => ({
    fn: 'push_recipients',
    args: { p_audience: audience, p_pref: pref, p_athlete: athlete },
  });

  switch (payload.table) {
    case 'announcements': {
      // Drafts are not news yet. An update that publishes one is, which is why
      // this fires on UPDATE as well as INSERT.
      if (!row.published_at) return null;
      if (payload.type === 'UPDATE' && payload.old_record?.published_at) return null;
      return {
        recipients: posted('announcements'),
        title: String(row.title ?? 'Clinic news'),
        body: String(row.body ?? '').slice(0, 160),
        path: '/',
      };
    }

    case 'practices': {
      const moved = payload.type === 'UPDATE';
      return {
        recipients: posted('practices'),
        ...message(moved ? 'practiceChanged' : 'newPractice', {
          place: (row.location_name as string | null) ?? 'Check the schedule for details.',
        }),
        path: '/schedule',
      };
    }

    case 'posts': {
      if (!row.published_at) return null;
      if (payload.type === 'UPDATE' && payload.old_record?.published_at) return null;
      return {
        recipients: posted('learn'),
        ...message('newLesson', { title: row.title as string | null }),
        path: '/learn',
      };
    }

    case 'meeting_slots': {
      if (payload.type !== 'INSERT') return null;
      // A call the coach set up with one runner (0034): that runner and their
      // parents hear when it is (0037).
      if (row.set_by_coach) {
        return {
          recipients: { fn: 'coach_call_recipients', args: { p_slot: row.id } },
          ...message('coachSetCall', {
            when: whenText(row.starts_at),
            how: HOW[String(row.mode)] ?? 'Call',
            topic: row.topic as string | null,
          }),
          path: '/meetings',
        };
      }
      // New open times. meeting_slot_recipients() sends one push for a sitting
      // of several times, and none at all for later ones in it.
      return {
        recipients: { fn: 'meeting_slot_recipients', args: { p_slot: row.id } },
        ...message('newMeetingTimes'),
        path: '/meetings',
      };
    }

    case 'plan_assignments': {
      // A runner given a plan. assignment_recipients() tells them and their
      // parents, and notes it so the edits that follow do not tell them again.
      if (payload.type !== 'INSERT') return null;
      return {
        recipients: { fn: 'assignment_recipients', args: { p_assignment: row.id } },
        ...message('newPlan'),
        path: '/training',
      };
    }

    case 'workouts': {
      // Added or changed in a plan. workout_recipients() tells the runners on it
      // at most once in 30 minutes, since a coach edits several in a row.
      if (payload.type === 'DELETE') return null;
      const day = DAYS[Number(row.day_of_week) - 1] ?? null;
      const week = row.week_number as number | null;

      // A race (0036). A new one, or a day just made a race, is news on its own
      // and goes out at once (race_recipients); a change to one waits out the
      // usual quiet spell like any workout edit.
      if (row.race) {
        const isNew = payload.type === 'INSERT' || !payload.old_record?.race;
        const events = Array.isArray(row.race_events)
          ? (row.race_events as { event?: string }[]).map((e) => e.event).filter(Boolean).join(', ')
          : '';
        return {
          recipients: {
            fn: isNew ? 'race_recipients' : 'workout_recipients',
            args: { p_plan: row.plan_id },
          },
          ...message(isNew ? 'raceAdded' : 'raceChanged', {
            meet: (row.meet as string | null) ?? (row.title as string | null),
            day,
            week,
            events,
          }),
          path: '/training',
        };
      }

      return {
        recipients: { fn: 'workout_recipients', args: { p_plan: row.plan_id } },
        ...message('workoutChanged', { workout: (row.title as string | null) ?? 'A workout', day, week }),
        path: '/training',
      };
    }

    default:
      return null;
  }
}

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return new Response('Not configured', { status: 500 });
  }

  // Before anything else, so an outside caller learns nothing about what would
  // have been sent.
  if (!(await callerIsDatabase(request, supabaseUrl, serviceKey))) {
    return new Response('Only the clinic database can send alerts', { status: 401 });
  }

  let payload: WebhookPayload;
  try {
    payload = await request.json();
  } catch {
    return new Response('Bad payload', { status: 400 });
  }

  const message = describe(payload);
  if (!message) {
    // Nothing to send is a success, not a failure — drafts and deletes land here.
    return Response.json({ sent: 0, reason: 'nothing to announce' });
  }

  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${message.recipients.fn}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
    },
    body: JSON.stringify(message.recipients.args),
  });

  if (!response.ok) {
    return new Response(`Could not resolve recipients: ${await response.text()}`, { status: 500 });
  }

  const recipients = (await response.json()) as Recipient[];
  if (recipients.length === 0) return Response.json({ sent: 0 });

  let sent = 0;
  const failures: string[] = [];

  for (let index = 0; index < recipients.length; index += BATCH_SIZE) {
    const batch = recipients.slice(index, index + BATCH_SIZE).map((recipient) => ({
      to: recipient.push_token,
      sound: 'default',
      title: message.title,
      body: message.body,
      data: { path: message.path },
    }));

    const push = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(batch),
    });

    // One bad batch should not stop the rest of the clinic being told.
    if (push.ok) sent += batch.length;
    else failures.push(await push.text());
  }

  return Response.json({ sent, failures });
});
