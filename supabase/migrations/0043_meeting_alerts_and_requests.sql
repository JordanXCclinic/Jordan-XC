-- Meet with Coach, better (0005, 0034, 0035, 0038).
--
--   - A family books or cancels a time: the coach who opened it gets an alert.
--   - The family gets a confirmation when they book, and a reminder about an
--     hour before. A meeting booked within 90 minutes of its start gets no
--     reminder, since the confirmation has only just arrived.
--   - A family can move a booking to another open time in one step, so they
--     never give up the old time before they hold the new one.
--   - A family can ask for a time when none of the open ones work. Staff get
--     an alert, see the request on Coach -> Meetings, and tick it off.
--
-- The alerts go out from the database, as the 7 PM log reminders do (0042):
-- push_send() posts to Expo with pg_net, which takes the device token alone,
-- so no key is involved. Every alert respects the "Meetings" switch in
-- Settings. A plain Postgres (the tests) has no pg_net; push_send() then only
-- records what it would have sent, in push_outbox.

-- ═══════════════════════════════════════════════════════════════════════════
--  Sending
-- ═══════════════════════════════════════════════════════════════════════════

-- What went out, kept two weeks: for the tests, and for finding out why
-- someone did not get an alert. Nobody reads it from the app.
create table push_outbox (
  id bigint generated always as identity primary key,
  messages jsonb not null,
  created_at timestamptz not null default now()
);
alter table push_outbox enable row level security;

create or replace function push_send(p_messages jsonb)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_count int := coalesce(jsonb_array_length(p_messages), 0);
  v_start int := 0;
begin
  if v_count = 0 then
    return 0;
  end if;

  delete from push_outbox where created_at < now() - interval '14 days';
  insert into push_outbox (messages) values (p_messages);

  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'net' and p.proname = 'http_post') then
    -- An alert that cannot go out must never undo the booking that caused it,
    -- so any failure here is a warning in the logs, not an error.
    begin
      -- Expo takes at most 100 messages a request.
      while v_start < v_count loop
        perform net.http_post(
          url := 'https://exp.host/--/api/v2/push/send',
          body := (select jsonb_agg(m) from (
                     select m from jsonb_array_elements(p_messages) with ordinality as e(m, n)
                      where n > v_start and n <= v_start + 100) batch),
          headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
        );
        v_start := v_start + 100;
      end loop;
    exception when others then
      raise warning 'push_send: % (%)', sqlerrm, sqlstate;
    end;
  end if;
  return v_count;
end;
$$;

-- ═══════════════════════════════════════════════════════════════════════════
--  Who hears
-- ═══════════════════════════════════════════════════════════════════════════

-- A runner and their parents, with meeting alerts on.
create or replace function meeting_family_targets(p_athlete uuid)
returns table (push_token text, is_runner boolean, runner_name text)
language sql stable security definer set search_path = public as $$
  select distinct on (p.push_token) p.push_token, p.id = r.id, r.full_name
    from profiles r
    join profiles p
      on p.id = r.id
      or exists (select 1 from guardian_links g where g.athlete_id = r.id and g.guardian_id = p.id)
   where r.id = p_athlete
     and p.push_token is not null
     and coalesce((p.notification_prefs ->> 'meetings')::boolean, false)
   order by p.push_token, (p.id = r.id) desc;
$$;

-- Staff with meeting alerts on: one coach, or all of them.
create or replace function meeting_staff_targets(p_coach uuid default null)
returns table (push_token text)
language sql stable security definer set search_path = public as $$
  select distinct p.push_token
    from profiles p
   where p.role in ('admin', 'coach')
     and (p_coach is null or p.id = p_coach)
     and p.push_token is not null
     and coalesce((p.notification_prefs ->> 'meetings')::boolean, false);
$$;

-- ═══════════════════════════════════════════════════════════════════════════
--  WHAT THE ALERTS SAY
--
--  Change the words between the single quotes. Write '' for an apostrophe
--  inside them (Coach''s). Fill-ins:
--    %1$s  the meeting time, like "Thu, Jan 8 at 7:00 PM"
--    %2$s  how it happens, like "Phone call" or "In person at Veterans Park"
--    %3$s  the runner's name (whole name for coaches, first name for parents)
--    %4$s  the other time: where it moved from, or the topic or request text
--  The reminder uses %1$s as just the time of day, like "7:00 PM".
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function meeting_alert_text(p_kind text, p_when text, p_how text, p_runner text, p_extra text)
returns jsonb
language sql immutable as $$
  select case p_kind
    -- To the coach
    when 'coach_booked' then jsonb_build_object(
      'title', format('New booking: %3$s', p_when, p_how, p_runner, p_extra),
      'body', case when p_extra is null
                then format('%1$s · %2$s.', p_when, p_how, p_runner, p_extra)
                else format('%1$s · %2$s. Topic: %4$s', p_when, p_how, p_runner, p_extra) end)
    when 'coach_cancelled' then jsonb_build_object(
      'title', format('Cancelled: %3$s', p_when, p_how, p_runner, p_extra),
      'body', format('%1$s. The time is open again.', p_when, p_how, p_runner, p_extra))
    when 'coach_moved' then jsonb_build_object(
      'title', format('Meeting moved: %3$s', p_when, p_how, p_runner, p_extra),
      'body', format('Now %1$s (was %4$s).', p_when, p_how, p_runner, p_extra))
    when 'coach_request' then jsonb_build_object(
      'title', format('Meeting request: %3$s', p_when, p_how, p_runner, p_extra),
      'body', format('“%4$s” Tap to open a time or set up a call.', p_when, p_how, p_runner, p_extra))
    -- To the runner (p_runner is null) or their parents (their first name)
    when 'family_booked' then jsonb_build_object(
      'title', 'Booked with Coach',
      'body', case when p_runner is null
                then format('Your meeting is %1$s · %2$s. Tap for the details.', p_when, p_how, p_runner, p_extra)
                else format('%3$s''s meeting is %1$s · %2$s. Tap for the details.', p_when, p_how, p_runner, p_extra) end)
    when 'family_moved' then jsonb_build_object(
      'title', 'Meeting moved',
      'body', case when p_runner is null
                then format('Your meeting is now %1$s · %2$s.', p_when, p_how, p_runner, p_extra)
                else format('%3$s''s meeting is now %1$s · %2$s.', p_when, p_how, p_runner, p_extra) end)
    when 'family_reminder' then jsonb_build_object(
      'title', case when p_runner is null
                 then format('Meeting with Coach at %1$s', p_when, p_how, p_runner, p_extra)
                 else format('%3$s''s meeting with Coach at %1$s', p_when, p_how, p_runner, p_extra) end,
      'body', format('%2$s. Tap for the details.', p_when, p_how, p_runner, p_extra))
  end;
$$;

-- "Thu, Jan 8 at 7:00 PM" in Birmingham time.
create or replace function meeting_when(p_at timestamptz)
returns text
language sql stable as $$
  select to_char(p_at at time zone 'America/Chicago', 'Dy, Mon FMDD "at" FMHH12:MI AM');
$$;

-- "Phone call", "Video call", "In person at Veterans Park".
create or replace function meeting_how(p_slot meeting_slots)
returns text
language sql stable as $$
  select case p_slot.mode
    when 'phone' then 'Phone call'
    when 'video' then 'Video call'
    else 'In person' || coalesce(' at ' || nullif(btrim(p_slot.location), ''), '')
  end;
$$;

-- The messages for one event, ready for push_send().
create or replace function meeting_coach_messages(p_kind text, p_coach uuid, p_slot meeting_slots, p_athlete uuid, p_extra text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(
           meeting_alert_text(p_kind, meeting_when(p_slot.starts_at), meeting_how(p_slot),
                              (select full_name from profiles where id = p_athlete), p_extra)
           || jsonb_build_object('to', t.push_token, 'sound', 'default',
                                 'data', jsonb_build_object('path', '/(tabs)/coach/meetings'))), '[]'::jsonb)
    from meeting_staff_targets(p_coach) t;
$$;

create or replace function meeting_family_messages(p_kind text, p_slot meeting_slots, p_when text default null)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(
           meeting_alert_text(p_kind, coalesce(p_when, meeting_when(p_slot.starts_at)), meeting_how(p_slot),
                              case when t.is_runner then null else split_part(t.runner_name, ' ', 1) end, null)
           || jsonb_build_object('to', t.push_token, 'sound', 'default',
                                 'data', jsonb_build_object('path', '/meetings'))), '[]'::jsonb)
    from meeting_family_targets(p_slot.booked_for) t;
$$;

-- ═══════════════════════════════════════════════════════════════════════════
--  Booking, cancelling and moving
-- ═══════════════════════════════════════════════════════════════════════════

alter table meeting_slots add column reminded_at timestamptz;
comment on column meeting_slots.reminded_at is
  'When the family was sent the hour-before reminder. Cleared when the time or the booking changes.';

-- A new time or a new booking deserves its own reminder.
create or replace function meeting_slots_reset_reminder()
returns trigger
language plpgsql as $$
begin
  if new.starts_at is distinct from old.starts_at or new.booked_for is distinct from old.booked_for then
    new.reminded_at := null;
  end if;
  return new;
end;
$$;

create trigger meeting_slots_reset_reminder
  before update on meeting_slots
  for each row execute function meeting_slots_reset_reminder();

-- As in 0035, plus the alerts.
create or replace function book_meeting_slot(
  p_slot uuid,
  p_athlete uuid,
  p_topic text default null
) returns meeting_slots
language plpgsql security definer set search_path = public as $$
declare
  v_slot meeting_slots%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  -- An athlete books for themselves; a guardian books for their own athlete.
  if not can_view_athlete(auth.uid(), p_athlete) then
    raise exception 'You can only book a meeting for your own athlete';
  end if;

  -- Locking here is what stops two families claiming the same time.
  select * into v_slot from meeting_slots where id = p_slot for update;

  if not found or v_slot.done_at is not null then
    raise exception 'That time is no longer available';
  end if;

  if v_slot.booked_for is not null then
    raise exception 'That time has already been taken';
  end if;

  if v_slot.starts_at < now() then
    raise exception 'That time has already passed';
  end if;

  update meeting_slots
     set booked_for = p_athlete,
         booked_by = auth.uid(),
         booked_at = now(),
         topic = nullif(btrim(coalesce(p_topic, '')), '')
   where id = p_slot
  returning * into v_slot;

  if v_slot.created_by is distinct from auth.uid() then
    perform push_send(meeting_coach_messages('coach_booked', v_slot.created_by, v_slot, p_athlete, v_slot.topic));
  end if;
  perform push_send(meeting_family_messages('family_booked', v_slot));

  return v_slot;
end;
$$;

-- As in 0034, plus telling the coach when a family cancels.
create or replace function cancel_meeting_booking(p_slot uuid)
returns meeting_slots
language plpgsql security definer set search_path = public as $$
declare
  v_slot meeting_slots%rowtype;
  v_athlete uuid;
begin
  select * into v_slot from meeting_slots where id = p_slot for update;

  if not found or v_slot.booked_for is null then
    raise exception 'That meeting is not booked';
  end if;

  if not can_view_athlete(auth.uid(), v_slot.booked_for) then
    raise exception 'You cannot cancel someone else''s meeting';
  end if;

  if v_slot.set_by_coach and not is_coach(auth.uid()) then
    raise exception 'Coach set up this call. Text Coach to change it';
  end if;

  v_athlete := v_slot.booked_for;

  -- Cancelling releases the time back to the pool rather than deleting it.
  update meeting_slots
     set booked_for = null, booked_by = null, booked_at = null, topic = null,
         set_by_coach = false
   where id = p_slot
  returning * into v_slot;

  if not is_coach(auth.uid()) and v_slot.starts_at > now() then
    perform push_send(meeting_coach_messages('coach_cancelled', v_slot.created_by, v_slot, v_athlete, null));
  end if;

  return v_slot;
end;
$$;

-- Moves a family's booking to another open time. Both rows are locked, in a
-- fixed order so two families moving at once cannot deadlock; the new time is
-- taken and the old one released in the same transaction, so the family never
-- holds neither.
create or replace function move_meeting_booking(p_from uuid, p_to uuid)
returns meeting_slots
language plpgsql security definer set search_path = public as $$
declare
  v_from meeting_slots%rowtype;
  v_to meeting_slots%rowtype;
  v_athlete uuid;
  v_topic text;
  v_was text;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if p_from = p_to then
    raise exception 'That is already your time';
  end if;

  perform 1 from meeting_slots where id in (p_from, p_to) order by id for update;
  select * into v_from from meeting_slots where id = p_from;
  select * into v_to from meeting_slots where id = p_to;

  if v_from.id is null or v_from.booked_for is null or v_from.done_at is not null then
    raise exception 'That meeting is not booked';
  end if;
  if not can_view_athlete(auth.uid(), v_from.booked_for) then
    raise exception 'You cannot move someone else''s meeting';
  end if;
  if v_from.set_by_coach and not is_coach(auth.uid()) then
    raise exception 'Coach set up this call. Text Coach to change it';
  end if;
  if v_from.starts_at < now() then
    raise exception 'That meeting has already started';
  end if;

  if v_to.id is null or v_to.done_at is not null then
    raise exception 'That time is no longer available';
  end if;
  if v_to.booked_for is not null then
    raise exception 'That time has already been taken';
  end if;
  if v_to.starts_at < now() then
    raise exception 'That time has already passed';
  end if;

  v_athlete := v_from.booked_for;
  v_topic := v_from.topic;
  v_was := meeting_when(v_from.starts_at);

  update meeting_slots
     set booked_for = null, booked_by = null, booked_at = null, topic = null
   where id = p_from
  returning * into v_from;

  update meeting_slots
     set booked_for = v_athlete, booked_by = auth.uid(), booked_at = now(), topic = v_topic
   where id = p_to
  returning * into v_to;

  -- The coach of the new time hears that it is now taken; the coach of the old
  -- one, if someone else, that theirs is open again.
  perform push_send(meeting_coach_messages('coach_moved', v_to.created_by, v_to, v_athlete, v_was));
  if v_from.created_by is distinct from v_to.created_by then
    perform push_send(meeting_coach_messages('coach_cancelled', v_from.created_by, v_from, v_athlete, null));
  end if;
  perform push_send(meeting_family_messages('family_moved', v_to));

  return v_to;
end;
$$;

-- ═══════════════════════════════════════════════════════════════════════════
--  The hour-before reminder
-- ═══════════════════════════════════════════════════════════════════════════

-- Marks the meetings starting within the hour as reminded and returns the
-- messages for them. Separate from sending so it can be tested at any time.
create or replace function queue_meeting_reminders(p_now timestamptz default now())
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_slot meeting_slots%rowtype;
  v_messages jsonb := '[]'::jsonb;
begin
  for v_slot in
    update meeting_slots
       set reminded_at = p_now
     where booked_for is not null
       and done_at is null
       and reminded_at is null
       and starts_at > p_now
       and starts_at <= p_now + interval '60 minutes'
       and (booked_at is null or booked_at <= starts_at - interval '90 minutes')
    returning *
  loop
    v_messages := v_messages || meeting_family_messages(
      'family_reminder', v_slot,
      to_char(v_slot.starts_at at time zone 'America/Chicago', 'FMHH12:MI AM'));
  end loop;
  return v_messages;
end;
$$;

-- Run every 10 minutes by pg_cron, so a reminder lands 50 to 60 minutes ahead.
create or replace function send_meeting_reminders()
returns int
language sql security definer set search_path = public as $$
  select push_send(queue_meeting_reminders(now()));
$$;

-- ═══════════════════════════════════════════════════════════════════════════
--  Asking for a time
-- ═══════════════════════════════════════════════════════════════════════════

create table meeting_requests (
  id uuid primary key default gen_random_uuid(),
  -- The runner it is about, and whoever asked: the runner or a parent.
  athlete_id uuid not null references profiles on delete cascade,
  requested_by uuid references profiles on delete set null,
  -- When works for them. Days and times, not a conversation.
  message text not null check (char_length(btrim(message)) between 1 and 500),
  created_at timestamptz not null default now(),
  -- Ticked off by a coach once a time is opened or a call set up.
  handled_at timestamptz,
  handled_by uuid references profiles on delete set null
);

create index on meeting_requests (athlete_id, created_at desc);
create index on meeting_requests (created_at desc) where handled_at is null;

alter table meeting_requests enable row level security;

-- Staff see every request; a family sees its own runner's. Nobody else, and
-- nobody writes the table directly: the two functions below do.
create policy meeting_requests_select on meeting_requests for select
  using (is_coach(auth.uid()) or can_view_athlete(auth.uid(), athlete_id));

create or replace function request_meeting_time(p_athlete uuid, p_message text)
returns meeting_requests
language plpgsql security definer set search_path = public as $$
declare
  v_message text := btrim(coalesce(p_message, ''));
  v_row meeting_requests%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if is_coach(auth.uid()) then
    raise exception 'Coaches open times instead';
  end if;
  if not can_view_athlete(auth.uid(), p_athlete) then
    raise exception 'You can only ask for a time for your own athlete';
  end if;
  if v_message = '' then
    raise exception 'Say which days and times work';
  end if;
  if char_length(v_message) > 500 then
    raise exception 'Keep it under 500 characters';
  end if;
  if (select count(*) from meeting_requests
       where athlete_id = p_athlete and created_at > now() - interval '24 hours') >= 3 then
    raise exception 'You have already asked today. Coach will be in touch';
  end if;

  insert into meeting_requests (athlete_id, requested_by, message)
  values (p_athlete, auth.uid(), v_message)
  returning * into v_row;

  perform push_send((
    select coalesce(jsonb_agg(
             meeting_alert_text('coach_request', null, null,
                                (select full_name from profiles where id = p_athlete),
                                left(v_message, 120) || case when char_length(v_message) > 120 then '…' else '' end)
             || jsonb_build_object('to', t.push_token, 'sound', 'default',
                                   'data', jsonb_build_object('path', '/(tabs)/coach/meetings'))), '[]'::jsonb)
      from meeting_staff_targets(null) t));

  return v_row;
end;
$$;

-- A coach ticks a request off, or back on.
create or replace function set_meeting_request_handled(p_request uuid, p_handled boolean)
returns meeting_requests
language plpgsql security definer set search_path = public as $$
declare
  v_row meeting_requests%rowtype;
begin
  if not is_coach(auth.uid()) then
    raise exception 'Only coaches can tick off a request';
  end if;
  update meeting_requests
     set handled_at = case when p_handled then now() end,
         handled_by = case when p_handled then auth.uid() end
   where id = p_request
  returning * into v_row;
  if not found then
    raise exception 'That request is gone';
  end if;
  return v_row;
end;
$$;

-- "Take a copy" in Settings includes the requests (0007, otherwise unchanged).
create or replace function export_my_data()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := auth.uid();
  v_out jsonb;
begin
  if v_id is null then
    raise exception 'Not signed in';
  end if;

  select jsonb_build_object(
    'exported_at', now(),
    'account', (select to_jsonb(p) from profiles p where p.id = v_id),
    'athlete_profile', (select to_jsonb(a) from athlete_profiles a where a.athlete_id = v_id),
    'personal_bests', coalesce((select jsonb_agg(to_jsonb(b)) from personal_bests b where b.athlete_id = v_id), '[]'::jsonb),
    'workout_logs', coalesce((select jsonb_agg(to_jsonb(l)) from workout_logs l where l.athlete_id = v_id), '[]'::jsonb),
    'attendance', coalesce((select jsonb_agg(to_jsonb(t)) from attendance t where t.athlete_id = v_id), '[]'::jsonb),
    'meetings', coalesce((select jsonb_agg(to_jsonb(m)) from meeting_slots m where m.booked_for = v_id), '[]'::jsonb),
    'meeting_requests', coalesce((select jsonb_agg(to_jsonb(q)) from meeting_requests q
                                   where q.athlete_id = v_id or q.requested_by = v_id), '[]'::jsonb),
    'guardian_links', coalesce((select jsonb_agg(to_jsonb(g)) from guardian_links g
                                 where g.guardian_id = v_id or g.athlete_id = v_id), '[]'::jsonb)
  ) into v_out;

  return v_out;
end;
$$;

-- ═══════════════════════════════════════════════════════════════════════════
--  Who may call what
-- ═══════════════════════════════════════════════════════════════════════════

-- Sending, and everything that lists push tokens, is for the database alone.
revoke all on function push_send(jsonb) from public, anon, authenticated;
revoke all on function meeting_family_targets(uuid) from public, anon, authenticated;
revoke all on function meeting_staff_targets(uuid) from public, anon, authenticated;
revoke all on function meeting_coach_messages(text, uuid, meeting_slots, uuid, text) from public, anon, authenticated;
revoke all on function meeting_family_messages(text, meeting_slots, text) from public, anon, authenticated;
revoke all on function queue_meeting_reminders(timestamptz) from public, anon, authenticated;
revoke all on function send_meeting_reminders() from public, anon, authenticated;

revoke all on function book_meeting_slot(uuid, uuid, text) from public, anon;
grant execute on function book_meeting_slot(uuid, uuid, text) to authenticated;
revoke all on function cancel_meeting_booking(uuid) from public, anon;
grant execute on function cancel_meeting_booking(uuid) to authenticated;
revoke all on function move_meeting_booking(uuid, uuid) from public, anon;
grant execute on function move_meeting_booking(uuid, uuid) to authenticated;
revoke all on function request_meeting_time(uuid, text) from public, anon;
grant execute on function request_meeting_time(uuid, text) to authenticated;
revoke all on function set_meeting_request_handled(uuid, boolean) from public, anon;
grant execute on function set_meeting_request_handled(uuid, boolean) to authenticated;
revoke all on function export_my_data() from public, anon;
grant execute on function export_my_data() to authenticated;

-- The reminder timer. pg_cron and pg_net are already on from 0042; a plain
-- Postgres (the tests) has neither, and skips this.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('meeting-reminders', '*/10 * * * *', 'select public.send_meeting_reminders()');
  end if;
end $$;
