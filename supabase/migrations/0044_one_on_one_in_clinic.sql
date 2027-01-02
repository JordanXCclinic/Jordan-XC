-- A one-on-one client who also signs up for the summer clinic.
--
-- The two programmes are kept apart by can_see_audience() (0010): a
-- one-on-one client sees "One-on-one clients" and "Everyone", and nothing
-- posted to "Clinic athletes". That is right for most clients, but a runner
-- coached one-on-one who also registers for the summer clinic missed every
-- clinic practice, announcement, lesson and photo, and so did their parents.
--
-- A second code is no answer: an account redeems exactly one, and the role
-- it carries stays. So the role is left alone, and staff mark the client as
-- in the clinic as well. Their one-on-one content, plan and bookings are
-- untouched; clinic content is added on top.

alter table profiles add column in_clinic boolean not null default false;

comment on column profiles.in_clinic is
  'A one-on-one client who is also in the summer clinic, so they and their
   guardians see clinic content too. Set only by staff, through
   set_in_clinic(); meaningless for any other role.';

-- Not in any column grant (0002, 0004, 0012), so nobody writes it directly.
-- Staff go through this, which keeps it to one-on-one clients.
create or replace function set_in_clinic(p_athlete uuid, p_in_clinic boolean)
returns profiles
language plpgsql security definer set search_path = public as $$
declare
  v_profile profiles%rowtype;
begin
  if not is_coach(auth.uid()) then
    raise exception 'Only coaches can change this';
  end if;

  update profiles
     set in_clinic = p_in_clinic
   where id = p_athlete
     and role = 'private_client'
  returning * into v_profile;

  if not found then
    raise exception 'That runner is not a one-on-one client';
  end if;

  return v_profile;
end;
$$;

revoke all on function set_in_clinic(uuid, boolean) from public, anon;
grant execute on function set_in_clinic(uuid, boolean) to authenticated;

-- The same rule as 0010, with the clinic reaching flagged one-on-one clients
-- and, through guardian_links as before, their parents. can_see_item() and
-- push_recipients() both call this, so the screens and the alerts agree.
create or replace function can_see_audience(uid uuid, aud audience)
returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when uid is null then false
    when is_coach(uid) then true
    when aud = 'coaches' then false
    when aud = 'everyone' then exists (select 1 from profiles where id = uid)
    when aud = 'clinic' then
      exists (select 1 from profiles
               where id = uid
                 and (role = 'athlete' or (role = 'private_client' and in_clinic)))
      or exists (select 1 from guardian_links g
                   join profiles a on a.id = g.athlete_id
                  where g.guardian_id = uid
                    and (a.role = 'athlete' or (a.role = 'private_client' and a.in_clinic)))
    when aud = 'private' then
      exists (select 1 from profiles where id = uid and role = 'private_client')
      or exists (select 1 from guardian_links g
                   join profiles a on a.id = g.athlete_id
                  where g.guardian_id = uid and a.role = 'private_client')
    else false
  end;
$$;
