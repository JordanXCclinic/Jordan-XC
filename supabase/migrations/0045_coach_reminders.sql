-- Coach reminders: a quick notification straight to phones.
--
-- Not an announcement. An announcement is news that stays on the home screen;
-- a reminder is "bring water and a hat tomorrow" or "shirts are in the
-- pavilion", worth a buzz now and nothing afterwards. So a reminder is only a
-- push, sent from the database through push_send() like the meeting alerts,
-- and families never see a list of them.
--
-- The coach chooses who hears it: a group (everyone, the clinic, one-on-one
-- clients, or the coaches), or runners picked by name. Within a group it can
-- go to runners and parents, parents only, or runners only. Picked runners
-- always take their parents with them, so a coach never sends a private
-- message to a single minor.
--
-- Staff keep a record of every reminder sent: what it said, who sent it, who
-- it went to, and how many phones. Nobody else reads it.

create table coach_reminders (
  id uuid primary key default gen_random_uuid(),
  sent_by uuid references profiles on delete set null,
  body text not null,
  -- A group, or the runners picked by name: exactly one of the two.
  audience audience,
  athlete_ids uuid[],
  reach text not null check (reach in ('both', 'parents', 'runners')),
  recipients int not null default 0,
  created_at timestamptz not null default now(),
  check ((audience is null) <> (athlete_ids is null))
);

comment on table coach_reminders is
  'Quick reminders staff sent as a push. Staff-only record; written only by send_reminder().';
comment on column coach_reminders.reach is
  'both: runners and parents. parents: parents only. runners: runners only (groups only).';
comment on column coach_reminders.recipients is 'How many phones it went to.';

create index on coach_reminders (created_at desc);

alter table coach_reminders enable row level security;

create policy coach_reminders_select on coach_reminders for select
  using (is_coach(auth.uid()));

revoke insert, update, delete on coach_reminders from authenticated, anon;

-- ═══════════════════════════════════════════════════════════════════════════
--  Who hears
-- ═══════════════════════════════════════════════════════════════════════════

-- Phones a reminder goes to. The sender is left out: they wrote it.
--
-- The alert setting is "coach_reminders", and it counts as on until someone
-- switches it off. Everyone's settings were saved before this existed, so
-- reading a missing key as off would silence the whole clinic.
create or replace function reminder_targets(p_sender uuid, p_audience audience, p_athletes uuid[], p_reach text)
returns table (profile_id uuid, push_token text)
language sql stable security definer set search_path = public as $$
  select distinct on (p.push_token) p.id, p.push_token
    from profiles p
   where p.push_token is not null
     and p.id is distinct from p_sender
     and coalesce((p.notification_prefs ->> 'coach_reminders')::boolean, true)
     and case
       -- Picked runners: each runner and their parents, or only the parents.
       when coalesce(cardinality(p_athletes), 0) > 0 then
         (p_reach = 'both' and p.role in ('athlete', 'private_client') and p.id = any (p_athletes))
         or (p.role = 'parent' and exists (select 1 from guardian_links g
                                             where g.guardian_id = p.id
                                               and g.athlete_id = any (p_athletes)))
       when p_audience = 'coaches' then p.role in ('admin', 'coach')
       -- "Everyone" really is everyone, the other coaches included.
       when p_audience = 'everyone' and p_reach = 'both' then true
       -- Otherwise the same rule as announcements, so a clinic reminder reaches
       -- exactly the people who can read clinic news.
       else can_see_audience(p.id, p_audience)
            and case p_reach
                  when 'runners' then p.role in ('athlete', 'private_client')
                  when 'parents' then p.role = 'parent'
                  else p.role in ('athlete', 'private_client', 'parent')
                end
     end
   order by p.push_token, p.id;
$$;

-- The checks a preview and a send share. Raises with a message the coach sees.
create or replace function reminder_check(p_audience audience, p_athletes uuid[], p_reach text)
returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_coach(auth.uid()) then
    raise exception 'Only coaches can send reminders';
  end if;

  if p_reach is null or p_reach not in ('both', 'parents', 'runners') then
    raise exception 'Choose who it goes to';
  end if;

  if coalesce(cardinality(p_athletes), 0) > 0 then
    if p_reach = 'runners' then
      raise exception 'A reminder to runners you pick also goes to their parents';
    end if;
    if exists (select 1 from unnest(p_athletes) a(id)
                where not exists (select 1 from profiles r
                                   where r.id = a.id and r.role in ('athlete', 'private_client'))) then
      raise exception 'Pick runners from the roster';
    end if;
  elsif p_audience is null then
    raise exception 'Choose who it goes to';
  end if;
end;
$$;

-- How many phones it would reach, for the count shown before sending.
create or replace function reminder_reach(
  p_audience audience default 'everyone',
  p_athletes uuid[] default null,
  p_reach text default 'both'
)
returns int
language plpgsql stable security definer set search_path = public as $$
begin
  perform reminder_check(p_audience, p_athletes, p_reach);
  return (select count(*)::int from reminder_targets(auth.uid(), p_audience, p_athletes, p_reach));
end;
$$;

-- ═══════════════════════════════════════════════════════════════════════════
--  Sending
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function send_reminder(
  p_body text,
  p_audience audience default 'everyone',
  p_athletes uuid[] default null,
  p_reach text default 'both'
)
returns coach_reminders
language plpgsql security definer set search_path = public as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_picked boolean := coalesce(cardinality(p_athletes), 0) > 0;
  v_title text;
  v_messages jsonb;
  v_row coach_reminders%rowtype;
begin
  perform reminder_check(p_audience, p_athletes, p_reach);

  if v_body = '' then
    raise exception 'Write the reminder first';
  end if;
  if char_length(v_body) > 240 then
    raise exception 'Keep a reminder under 240 characters. Longer news belongs in an announcement.';
  end if;

  -- A slip of the thumb should not buzz every phone in the clinic twenty times.
  if (select count(*) from coach_reminders
       where sent_by = auth.uid() and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'That is 10 reminders in the last hour. Wait a little before sending another.';
  end if;

  -- "Coach Will", from the sender's own name.
  select coalesce('Coach ' || nullif(split_part(btrim(full_name), ' ', 1), ''), 'Jordan XC Clinic')
    into v_title
    from profiles where id = auth.uid();

  select coalesce(jsonb_agg(jsonb_build_object(
           'to', t.push_token, 'title', v_title, 'body', v_body, 'sound', 'default')), '[]'::jsonb)
    into v_messages
    from reminder_targets(auth.uid(),
                          case when v_picked then null else p_audience end,
                          case when v_picked then p_athletes end,
                          p_reach) t;

  insert into coach_reminders (sent_by, body, audience, athlete_ids, reach, recipients)
  values (auth.uid(), v_body,
          case when v_picked then null else p_audience end,
          case when v_picked then (select array_agg(distinct a) from unnest(p_athletes) a) end,
          p_reach, push_send(v_messages))
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function reminder_targets(uuid, audience, uuid[], text) from public, anon, authenticated;
revoke all on function reminder_check(audience, uuid[], text) from public, anon, authenticated;
revoke all on function reminder_reach(audience, uuid[], text) from public, anon;
grant execute on function reminder_reach(audience, uuid[], text) to authenticated;
revoke all on function send_reminder(text, audience, uuid[], text) from public, anon;
grant execute on function send_reminder(text, audience, uuid[], text) to authenticated;
