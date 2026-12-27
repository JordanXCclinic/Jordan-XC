-- An evening reminder to log the day's workout.
--
-- At 7 PM in Birmingham, a runner with a workout or race on their plan today
-- and nothing logged gets one push: "Log today's workout". A runner the parent
-- manages (no phone of their own, 0019) is reminded through their parents.
-- Rest days are skipped. Each runner is reminded at most once a day; the
-- log_reminders table records who has been, so a timer that runs twice cannot
-- send twice.
--
-- It is sent from the database itself: pg_cron runs send_log_reminders() every
-- hour, it does nothing outside the 7 PM hour, and pg_net posts the messages
-- to Expo. Nothing here needs a key: Expo's push service takes the device
-- token alone, as the notify Edge Function's pushes do.
--
-- The new "reminders" preference is on unless someone has switched it off:
-- people who set up notifications before this existed have no such key.

create table log_reminders (
  athlete_id uuid not null references profiles on delete cascade,
  day date not null,
  sent_at timestamptz not null default now(),
  primary key (athlete_id, day)
);

-- Nobody reads or writes this from the app: only the functions below.
alter table log_reminders enable row level security;

-- Runners with a workout planned on this day (not a rest day) and nothing
-- logged on it. A runner's plan is the one that started most recently on or
-- before the day; its week counts from the Monday of the week it starts in,
-- as the app does (lib/training.ts).
create or replace function log_reminder_due(p_day date)
returns table (athlete_id uuid, workout_title text, race boolean)
language sql stable security definer set search_path = public as $$
  with current_plan as (
    select distinct on (a.athlete_id) a.athlete_id, a.plan_id, a.starts_on
      from plan_assignments a
      join profiles p on p.id = a.athlete_id
     where p.role in ('athlete', 'private_client')
       and a.starts_on <= p_day
     order by a.athlete_id, a.starts_on desc
  )
  select c.athlete_id, w.title, w.race
    from current_plan c
    join workouts w
      on w.plan_id = c.plan_id
     and w.week_number = (p_day - (c.starts_on - (extract(isodow from c.starts_on)::int - 1))) / 7 + 1
     and w.day_of_week = extract(isodow from p_day)::int
     and not w.rest
   where not exists (
     select 1 from workout_logs l where l.athlete_id = c.athlete_id and l.logged_on = p_day
   );
$$;

-- Who to tell about each runner due: the runner, or for a runner the parent
-- manages, their parents. Only phones with notifications on and reminders not
-- switched off.
create or replace function log_reminder_targets(p_day date)
returns table (athlete_id uuid, push_token text, workout_title text, race boolean, runner_name text, for_parent boolean)
language sql stable security definer set search_path = public as $$
  select d.athlete_id, p.push_token, d.workout_title, d.race, r.full_name, p.id <> d.athlete_id
    from log_reminder_due(p_day) d
    join profiles r on r.id = d.athlete_id
    join profiles p
      on (not r.managed and p.id = d.athlete_id)
      or (r.managed and exists (
            select 1 from guardian_links g where g.athlete_id = d.athlete_id and g.guardian_id = p.id))
   where p.push_token is not null
     and coalesce((p.notification_prefs ->> 'reminders')::boolean, true);
$$;

-- ═══════════════════════════════════════════════════════════════════════════
--  WHAT THE REMINDER SAYS
--  Change the words between the single quotes. %s is filled in: the
--  workout's name, and in the parents' version the runner's first name then
--  the workout. Write '' for an apostrophe inside the quotes (today''s).
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function log_reminder_message(p_title text, p_race boolean, p_runner text, p_for_parent boolean)
returns jsonb
language sql immutable as $$
  select case
    when p_for_parent and p_race then jsonb_build_object(
      'title', 'Log the race times',
      'body', format('%s raced today (%s). Tap to add their times.', split_part(p_runner, ' ', 1), p_title))
    when p_for_parent then jsonb_build_object(
      'title', 'Log today''s workout',
      'body', format('%s had %s planned today. Tap to log it for them.', split_part(p_runner, ' ', 1), p_title))
    when p_race then jsonb_build_object(
      'title', 'Log your race times',
      'body', format('How did %s go? Tap to add your times.', p_title))
    else jsonb_build_object(
      'title', 'Log today''s workout',
      'body', format('%s is on your plan today. Tap to log it.', p_title))
  end;
$$;

-- Marks the day's due runners as reminded and returns the push messages for
-- the ones not reminded already. Separate from sending so it can be tested.
create or replace function queue_log_reminders(p_day date)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_messages jsonb;
begin
  with fresh as (
    insert into log_reminders (athlete_id, day)
    select distinct d.athlete_id, p_day from log_reminder_due(p_day) d
    on conflict do nothing
    returning athlete_id
  )
  select coalesce(jsonb_agg(
           log_reminder_message(t.workout_title, t.race, t.runner_name, t.for_parent)
             || jsonb_build_object('to', t.push_token, 'sound', 'default', 'data', jsonb_build_object('path', '/training'))
         ), '[]'::jsonb)
    into v_messages
    from log_reminder_targets(p_day) t
   where t.athlete_id in (select athlete_id from fresh);
  return v_messages;
end;
$$;

-- Run every hour by pg_cron; sends only in the 7 PM hour, Birmingham time.
create or replace function send_log_reminders()
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_local timestamp := now() at time zone 'America/Chicago';
  v_messages jsonb;
  v_count int;
  v_start int := 0;
begin
  if extract(hour from v_local) <> 19 then
    return 0;
  end if;
  v_messages := queue_log_reminders(v_local::date);
  v_count := jsonb_array_length(v_messages);
  -- Expo takes at most 100 messages a request.
  while v_start < v_count loop
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := (select jsonb_agg(m) from (
                 select m from jsonb_array_elements(v_messages) with ordinality as e(m, n)
                  where n > v_start and n <= v_start + 100) batch),
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
    );
    v_start := v_start + 100;
  end loop;
  return v_count;
end;
$$;

revoke all on function log_reminder_due(date) from public, anon, authenticated;
revoke all on function log_reminder_targets(date) from public, anon, authenticated;
revoke all on function queue_log_reminders(date) from public, anon, authenticated;
revoke all on function send_log_reminders() from public, anon, authenticated;

-- The timer. On Supabase both extensions are available; a plain Postgres (the
-- tests) has neither, and skips this.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('log-reminders', '0 * * * *', 'select public.send_log_reminders()');
  end if;
end $$;
