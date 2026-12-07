-- Best times to the hundredth, and two new alerts.
--
-- Personal bests were whole seconds, while race results (0036) are kept to
-- the hundredth. A best can now hold hundredths too; a whole-second time is
-- still a whole number, so nobody has to type them.
alter table personal_bests
  alter column result_seconds type numeric(8, 2);

comment on column personal_bests.result_seconds is
  'The best time in seconds, to the hundredth when the runner gives one: 298.32 is 4:58.32, 1188 is 19:48.';

-- A race added to a plan is news on its own, so it is not held back by the
-- 30-minute quiet spell that keeps a run of workout edits to one alert (0024).
-- It still stamps plan_notices, so the edits that follow it stay quiet.
create or replace function race_recipients(p_plan uuid)
returns table (profile_id uuid, push_token text)
language plpgsql security definer set search_path = public as $$
declare
  v_athletes uuid[];
begin
  select coalesce(array_agg(a.athlete_id), '{}') into v_athletes
    from plan_assignments a
   where a.plan_id = p_plan;

  if cardinality(v_athletes) = 0 then
    return;
  end if;

  insert into plan_notices (plan_id, athlete_id, sent_at)
  select p_plan, unnest(v_athletes), now()
  on conflict on constraint plan_notices_pkey do update set sent_at = excluded.sent_at;

  return query select * from training_push_targets(v_athletes);
end;
$$;
revoke all on function race_recipients(uuid) from public, anon, authenticated;

-- A call the coach set up with a runner (0034): the runner and their parents
-- hear about it, if they keep meeting alerts on. Nobody else does, since the
-- call is theirs alone.
create or replace function coach_call_recipients(p_slot uuid)
returns table (profile_id uuid, push_token text)
language sql stable security definer set search_path = public as $$
  select distinct on (p.push_token) p.id, p.push_token
    from meeting_slots s
    join profiles p
      on p.id = s.booked_for
      or exists (select 1 from guardian_links g
                  where g.guardian_id = p.id and g.athlete_id = s.booked_for)
   where s.id = p_slot
     and s.set_by_coach
     and s.starts_at > now()
     and p.push_token is not null
     and coalesce((p.notification_prefs ->> 'meetings')::boolean, false)
   order by p.push_token, p.id;
$$;
revoke all on function coach_call_recipients(uuid) from public, anon, authenticated;
