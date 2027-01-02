\set ON_ERROR_STOP on

-- Fixed ids so assertions are readable.
\set coach   '''11111111-1111-1111-1111-111111111111'''
\set athlete '''22222222-2222-2222-2222-222222222222'''
\set parent  '''33333333-3333-3333-3333-333333333333'''
\set sneak   '''44444444-4444-4444-4444-444444444444'''
\set fam     '''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'''

insert into auth.users (id) values (:coach), (:athlete), (:parent), (:sneak);
insert into profiles (id, full_name, role) values (:coach, 'Will Jordan', 'admin');

insert into invite_codes (code, role, full_name, season, family_id, created_by) values
  ('ATH12345', 'athlete', 'Sam Runner', '2026', :fam, :coach),
  ('PAR12345', 'parent',  'Pat Runner', '2026', :fam, :coach),
  ('EXP00000', 'athlete', 'Old Code',   '2025', null, :coach);

update invite_codes set expires_at = now() - interval '1 day' where code = 'EXP00000';

-- Athlete signs in and redeems. Lowercase input exercises the normalization.
set role authenticated;
select set_config('request.jwt.claim.sub', :athlete, false);
select redeem_invite_code('  ath12345  ');

do $$
begin
  if (select role from profiles where id = '22222222-2222-2222-2222-222222222222') = 'athlete'
  then raise notice 'PASS: athlete code assigned the athlete role';
  else raise notice 'FAIL: wrong role after redemption';
  end if;
end $$;

-- The bug this migration exists to close.
do $$
begin
  update profiles set role = 'admin' where id = auth.uid();
  raise notice 'FAIL: athlete escalated themselves to admin';
exception when others then
  raise notice 'PASS: role escalation blocked (%)', sqlerrm;
end $$;

-- Editing their own name must still work.
do $$
begin
  update profiles set full_name = 'Sam R.' where id = auth.uid();
  raise notice 'PASS: athlete can still edit their own name';
exception when others then
  raise notice 'FAIL: athlete cannot edit own name (%)', sqlerrm;
end $$;

-- A redeemed code cannot be handed to someone else.
select set_config('request.jwt.claim.sub', :sneak, false);
do $$
begin
  perform redeem_invite_code('ATH12345');
  raise notice 'FAIL: a used code was accepted again';
exception when others then
  raise notice 'PASS: used code rejected (%)', sqlerrm;
end $$;

do $$
begin
  perform redeem_invite_code('EXP00000');
  raise notice 'FAIL: an expired code was accepted';
exception when others then
  raise notice 'PASS: expired code rejected (%)', sqlerrm;
end $$;

-- Codes must not be readable by a non-coach.
do $$
declare n int;
begin
  select count(*) into n from invite_codes;
  if n = 0 then raise notice 'PASS: non-coach cannot read invite codes';
  else raise notice 'FAIL: non-coach read % invite codes', n;
  end if;
end $$;

-- Parent redeems second; the guardian link should form anyway.
select set_config('request.jwt.claim.sub', :parent, false);
select redeem_invite_code('PAR12345');

reset role;
do $$
declare n int;
begin
  select count(*) into n from guardian_links
   where athlete_id = '22222222-2222-2222-2222-222222222222'
     and guardian_id = '33333333-3333-3333-3333-333333333333';
  if n = 1 then raise notice 'PASS: parent linked to athlete across separate redemptions';
  else raise notice 'FAIL: guardian link count = %', n;
  end if;
end $$;

-- Parent can see their own athlete; an unrelated user cannot.
set role authenticated;
select set_config('request.jwt.claim.sub', :parent, false);
do $$
declare n int;
begin
  select count(*) into n from profiles
   where id = '22222222-2222-2222-2222-222222222222';
  if n = 1 then raise notice 'PASS: parent can see their athlete';
  else raise notice 'FAIL: parent cannot see their athlete';
  end if;
end $$;

select set_config('request.jwt.claim.sub', :sneak, false);
do $$
declare n int;
begin
  select count(*) into n from profiles
   where id = '22222222-2222-2222-2222-222222222222';
  if n = 0 then raise notice 'PASS: unrelated user cannot see the athlete';
  else raise notice 'FAIL: unrelated user can see the athlete';
  end if;
end $$;

reset role;

-- Code generation (0003).

\set newathlete '''55555555-5555-5555-5555-555555555555'''
\set newparent  '''66666666-6666-6666-6666-666666666666'''

insert into auth.users (id) values (:newathlete), (:newparent);

create table issued (athlete_code text, parent_code text);
grant all on issued to authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub', :coach, false);
insert into issued select * from create_family_codes('New Runner', '2026');

do $$
declare a text; p text;
begin
  select athlete_code, parent_code into a, p from issued;
  if a ~ '^[ABCDEFGHJKLMNPQR]{10}$' and p ~ '^[ABCDEFGHJKLMNPQR]{10}$' and a <> p
  then raise notice 'PASS: generated codes are well formed and distinct';
  else raise notice 'FAIL: malformed codes a=% p=%', a, p;
  end if;
end $$;

-- An athlete must not be able to mint codes for anyone.
select set_config('request.jwt.claim.sub', :athlete, false);
do $$
begin
  perform create_family_codes('Sneaky Runner', '2026');
  raise notice 'FAIL: a non-coach generated invite codes';
exception when others then
  raise notice 'PASS: non-coach cannot generate codes (%)', sqlerrm;
end $$;

-- Assistants have the head coach's tools (0022): they hand out codes too.
reset role;
insert into auth.users (id) values ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee');
insert into profiles (id, full_name, role)
values ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'Brody Ahlemeyer', 'coach');

set role authenticated;
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', false);
do $$
begin
  perform create_family_codes('Someone New', '2026');
  raise notice 'PASS: an assistant coach can issue clinic codes';
exception when others then
  raise notice 'FAIL: an assistant coach could not issue clinic codes (%)', sqlerrm;
end $$;

do $$
declare n int;
begin
  select count(*) into n from invite_codes where full_name like 'Someone New%';
  if n = 2 then raise notice 'PASS: an assistant coach can read the code table';
  else raise notice 'FAIL: an assistant read % of the codes they issued', n;
  end if;
end $$;

-- Coach codes: any coach can bring on another, nobody else can, and the code
-- carries the role 'coach' through redeem_invite_code().
reset role;
create table coach_issued (code text);
grant all on coach_issued to authenticated;
set role authenticated;
insert into coach_issued select create_coach_code('New Assistant', '2026');

do $$
declare c text;
begin
  select code into c from coach_issued;
  if c ~ '^[ABCDEFGHJKLMNPQR]{10}$'
     and exists (select 1 from invite_codes
                  where code = c and role = 'coach' and family_id is null
                    and full_name = 'New Assistant')
  then raise notice 'PASS: a coach code is well formed, for one coach, with no family';
  else raise notice 'FAIL: coach code wrong (%)', c;
  end if;
end $$;

do $$
begin
  perform create_coach_code('   ', '2026');
  raise notice 'FAIL: a coach code was made without a name';
exception when others then
  raise notice 'PASS: a coach code needs a name (%)', sqlerrm;
end $$;

select set_config('request.jwt.claim.sub', :athlete, false);
do $$
begin
  perform create_coach_code('Sneaky Coach', '2026');
  raise notice 'FAIL: an athlete made a coach code';
exception when others then
  raise notice 'PASS: an athlete cannot make a coach code (%)', sqlerrm;
end $$;

reset role;
insert into auth.users (id) values ('eeeeeeee-eeee-eeee-eeee-000000000002');
set role authenticated;
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-eeee-eeee-000000000002', false);
select redeem_invite_code((select code from coach_issued));
reset role;
do $$
begin
  if (select role from profiles where id = 'eeeeeeee-eeee-eeee-eeee-000000000002') = 'coach'
     and (select redeemed_by from invite_codes where code = (select code from coach_issued))
         = 'eeeeeeee-eeee-eeee-eeee-000000000002'
  then raise notice 'PASS: redeeming a coach code makes an assistant coach';
  else raise notice 'FAIL: a coach code did not make a coach';
  end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', false);

-- They still have every other staff power.
do $$
begin
  insert into practices (starts_at, location_name, created_by)
  values (now() + interval '9 days', 'Veterans Park', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee');
  raise notice 'PASS: an assistant coach can still post a practice';
exception when others then
  raise notice 'FAIL: an assistant coach could not post a practice (%)', sqlerrm;
end $$;

select set_config('request.jwt.claim.sub', :coach, false);

-- The generated pair must work end to end.
do $$
declare a text; p text;
begin
  select athlete_code, parent_code into a, p from issued;

  perform set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false);
  perform redeem_invite_code(a);

  perform set_config('request.jwt.claim.sub', '66666666-6666-6666-6666-666666666666', false);
  perform redeem_invite_code(p);

  if (select role from profiles where id = '55555555-5555-5555-5555-555555555555') = 'athlete'
     and (select role from profiles where id = '66666666-6666-6666-6666-666666666666') = 'parent'
  then raise notice 'PASS: generated codes assign the right roles';
  else raise notice 'FAIL: generated codes assigned wrong roles';
  end if;
end $$;

reset role;
do $$
declare n int;
begin
  select count(*) into n from guardian_links
   where athlete_id = '55555555-5555-5555-5555-555555555555'
     and guardian_id = '66666666-6666-6666-6666-666666666666';
  if n = 1 then raise notice 'PASS: generated pair links parent to athlete';
  else raise notice 'FAIL: generated pair did not link (count %)', n;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Intake forms (0004, narrowed by 0008 and 0009).
--
-- athlete 22… and parent 33… are linked. athlete 55… is a real, unrelated
-- athlete — a better probe than a user with no profile at all, because it is
-- the case that actually happens: two families in the same clinic.
-- ---------------------------------------------------------------------------

set role authenticated;
select set_config('request.jwt.claim.sub', :athlete, false);

do $$
begin
  insert into athlete_profiles (athlete_id, school, grade, emergency_contact_name, emergency_contact_phone)
  values (auth.uid(), 'Mountain Brook', '9th', 'Pat Runner', '205-555-0134');
  raise notice 'PASS: athlete can fill in their own intake form';
exception when others then
  raise notice 'FAIL: athlete cannot write own intake form (%)', sqlerrm;
end $$;

-- Guardians fill these in for younger runners, so they get write access too.
select set_config('request.jwt.claim.sub', :parent, false);
do $$
declare v_notes text;
begin
  select emergency_contact_phone into v_notes from athlete_profiles
   where athlete_id = '22222222-2222-2222-2222-222222222222';
  if v_notes = '205-555-0134'
  then raise notice 'PASS: parent can read their athlete''s emergency contact';
  else raise notice 'FAIL: parent could not read the emergency contact (got %)', coalesce(v_notes, 'null');
  end if;
end $$;

do $$
begin
  update athlete_profiles set goals = 'Break 18:00'
   where athlete_id = '22222222-2222-2222-2222-222222222222';
  if found then raise notice 'PASS: parent can update their athlete''s intake form';
  else raise notice 'FAIL: parent update matched no rows';
  end if;
exception when others then
  raise notice 'FAIL: parent cannot update intake form (%)', sqlerrm;
end $$;

-- The whole point of the separate table: another clinic family sees nothing.
select set_config('request.jwt.claim.sub', :newathlete, false);
do $$
declare n int;
begin
  select count(*) into n from athlete_profiles
   where athlete_id = '22222222-2222-2222-2222-222222222222';
  if n = 0 then raise notice 'PASS: another athlete cannot read the intake form';
  else raise notice 'FAIL: another athlete read % intake rows', n;
  end if;
end $$;

do $$
begin
  insert into athlete_profiles (athlete_id, school)
  values ('22222222-2222-2222-2222-222222222222', 'injected by a stranger');
  raise notice 'FAIL: a stranger wrote to someone else''s intake form';
exception when others then
  raise notice 'PASS: stranger cannot write another athlete''s intake form (%)', sqlerrm;
end $$;

-- Staff see every athlete: they are the ones reading it at practice.
select set_config('request.jwt.claim.sub', :coach, false);
do $$
declare n int;
begin
  select count(*) into n from athlete_profiles
   where athlete_id = '22222222-2222-2222-2222-222222222222';
  if n = 1 then raise notice 'PASS: coach can read an athlete''s intake form';
  else raise notice 'FAIL: coach cannot read the intake form';
  end if;
end $$;

-- Finishing setup writes the athlete's own name, phone, and onboarded_at in one
-- statement. That is the exact update the app makes, and the column grants have
-- to allow it without opening a door to role.
select set_config('request.jwt.claim.sub', :athlete, false);
do $$
begin
  update profiles
     set full_name = 'Sam Runner', phone = '205-555-0134', onboarded_at = now()
   where id = auth.uid();
  raise notice 'PASS: athlete can finish their own setup';
exception when others then
  raise notice 'FAIL: athlete cannot complete setup (%)', sqlerrm;
end $$;

do $$
begin
  update profiles set onboarded_at = now(), role = 'coach' where id = auth.uid();
  raise notice 'FAIL: role rode along with an onboarding update';
exception when others then
  raise notice 'PASS: role still cannot ride along with setup (%)', sqlerrm;
end $$;

-- Personal bests follow the same boundary.
select set_config('request.jwt.claim.sub', :athlete, false);
insert into personal_bests (athlete_id, event, result_seconds) values (:athlete, '5K', 1103);

select set_config('request.jwt.claim.sub', :newathlete, false);
do $$
declare n int;
begin
  select count(*) into n from personal_bests
   where athlete_id = '22222222-2222-2222-2222-222222222222';
  if n = 0 then raise notice 'PASS: another athlete cannot read personal bests';
  else raise notice 'FAIL: another athlete read % personal bests', n;
  end if;
end $$;

-- The clinic handles injuries, conditions, allergies and medication with parents
-- directly. The app holds no health information at all, and there must be
-- nowhere in the schema to put any — this is what lets both stores be told the
-- app collects no health data.
reset role;
do $$
declare n int; cols text;
begin
  select count(*), string_agg(column_name, ', ') into n, cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'athlete_profiles'
     and column_name in ('medical_notes', 'medical_conditions', 'allergies',
                         'medications', 'injury_history', 'current_injuries',
                         'physician', 'conditions');
  if n = 0 then raise notice 'PASS: the schema has nowhere to store health information';
  else raise notice 'FAIL: health column(s) came back into athlete_profiles: %', cols;
  end if;
end $$;
set role authenticated;

-- ---------------------------------------------------------------------------
-- Meeting slots (0005).
-- ---------------------------------------------------------------------------

reset role;
insert into meeting_slots (id, starts_at, created_by) values
  ('77777777-7777-7777-7777-777777777777', now() + interval '3 days', :coach),
  ('88888888-8888-8888-8888-888888888888', now() + interval '4 days', :coach);
-- A time that has already gone by must not be bookable.
insert into meeting_slots (id, starts_at, created_by)
values ('99999999-9999-9999-9999-999999999999', now() - interval '1 day', :coach);

set role authenticated;

-- A family must not be able to invent their own slot.
select set_config('request.jwt.claim.sub', :parent, false);
do $$
begin
  insert into meeting_slots (starts_at, created_by)
  values (now() + interval '1 day', '33333333-3333-3333-3333-333333333333');
  raise notice 'FAIL: a parent created their own meeting slot';
exception when others then
  raise notice 'PASS: non-coach cannot create meeting slots (%)', sqlerrm;
end $$;

-- The parent books on behalf of their own athlete.
do $$
begin
  perform book_meeting_slot('77777777-7777-7777-7777-777777777777',
                            '22222222-2222-2222-2222-222222222222',
                            'Summer goals');
  raise notice 'PASS: parent booked a slot for their athlete';
exception when others then
  raise notice 'FAIL: parent could not book (%)', sqlerrm;
end $$;

do $$
begin
  perform book_meeting_slot('77777777-7777-7777-7777-777777777777',
                            '22222222-2222-2222-2222-222222222222');
  raise notice 'FAIL: a taken slot was booked twice';
exception when others then
  raise notice 'PASS: double booking rejected (%)', sqlerrm;
end $$;

do $$
begin
  perform book_meeting_slot('99999999-9999-9999-9999-999999999999',
                            '22222222-2222-2222-2222-222222222222');
  raise notice 'FAIL: a past slot was booked';
exception when others then
  raise notice 'PASS: past slot rejected (%)', sqlerrm;
end $$;

-- Booking for someone else's child is the attack that matters here.
select set_config('request.jwt.claim.sub', :newparent, false);
do $$
begin
  perform book_meeting_slot('88888888-8888-8888-8888-888888888888',
                            '22222222-2222-2222-2222-222222222222');
  raise notice 'FAIL: a stranger booked a meeting for another athlete';
exception when others then
  raise notice 'PASS: cannot book for an athlete you are not linked to (%)', sqlerrm;
end $$;

-- Another family sees the open time but not who took the booked one.
do $$
declare n_open int; n_taken int;
begin
  select count(*) into n_open from meeting_slots
   where id = '88888888-8888-8888-8888-888888888888';
  select count(*) into n_taken from meeting_slots
   where id = '77777777-7777-7777-7777-777777777777';
  if n_open = 1 and n_taken = 0
  then raise notice 'PASS: open slots are visible, other families'' bookings are not';
  else raise notice 'FAIL: slot visibility wrong (open %, taken %)', n_open, n_taken;
  end if;
end $$;

-- Cancelling releases the time instead of destroying it.
select set_config('request.jwt.claim.sub', :parent, false);
do $$
begin
  perform cancel_meeting_booking('77777777-7777-7777-7777-777777777777');
  if exists (select 1 from meeting_slots
              where id = '77777777-7777-7777-7777-777777777777' and booked_for is null)
  then raise notice 'PASS: cancelling returns the slot to the open pool';
  else raise notice 'FAIL: slot was not released';
  end if;
exception when others then
  raise notice 'FAIL: guardian could not cancel (%)', sqlerrm;
end $$;

-- ---------------------------------------------------------------------------
-- Photos (0006). Pictures of minors: staff post, the clinic looks.
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claim.sub', :athlete, false);
do $$
begin
  insert into photos (storage_path, uploaded_by)
  values ('2026/sneaky.jpg', '22222222-2222-2222-2222-222222222222');
  raise notice 'FAIL: an athlete posted a photo';
exception when others then
  raise notice 'PASS: athletes cannot post photos (%)', sqlerrm;
end $$;

select set_config('request.jwt.claim.sub', :coach, false);
insert into photos (storage_path, caption, uploaded_by) values ('2026/team.jpg', 'Week one', :coach);

select set_config('request.jwt.claim.sub', :athlete, false);
do $$
declare n int;
begin
  select count(*) into n from photos where storage_path = '2026/team.jpg';
  if n = 1 then raise notice 'PASS: clinic members can see posted photos';
  else raise notice 'FAIL: athlete cannot see clinic photos';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Audience scoping and parent-entered logs (0010).
--
-- athlete 22… is a clinic athlete with parent 33…. newathlete 55… is also a
-- clinic athlete. A one-on-one client is added here so the two programmes can
-- be tested against each other, which is the isolation that matters.
-- ---------------------------------------------------------------------------

reset role;

\set solo '''cccccccc-cccc-cccc-cccc-cccccccccccc'''
insert into auth.users (id) values (:solo);
insert into profiles (id, full_name, role) values (:solo, 'Lena Marsh', 'private_client');

insert into announcements (id, author_id, title, body, audience, published_at) values
  ('d0000000-0000-0000-0000-000000000001', :coach, 'Clinic news',   'x', 'clinic',   now()),
  ('d0000000-0000-0000-0000-000000000002', :coach, 'Private note',  'x', 'private',  now()),
  ('d0000000-0000-0000-0000-000000000003', :coach, 'Staff only',    'x', 'coaches',  now()),
  ('d0000000-0000-0000-0000-000000000004', :coach, 'For everyone',  'x', 'everyone', now());

insert into practices (id, starts_at, location_name, created_by, audience) values
  ('d0000000-0000-0000-0000-000000000011', now() + interval '2 days', 'Jemison Trail', :coach, 'clinic'),
  ('d0000000-0000-0000-0000-000000000012', now() + interval '3 days', 'Track',         :coach, 'private');

set role authenticated;

-- A clinic athlete sees clinic and everyone, and neither the private content
-- nor anything marked for staff.
select set_config('request.jwt.claim.sub', :athlete, false);
do $$
declare n_clinic int; n_private int; n_staff int; n_all int;
begin
  select count(*) into n_clinic  from announcements where audience = 'clinic';
  select count(*) into n_private from announcements where audience = 'private';
  select count(*) into n_staff   from announcements where audience = 'coaches';
  select count(*) into n_all     from announcements where audience = 'everyone';
  if n_clinic = 1 and n_private = 0 and n_staff = 0 and n_all = 1
  then raise notice 'PASS: a clinic athlete sees clinic and everyone, not private or staff';
  else raise notice 'FAIL: clinic athlete saw clinic %, private %, staff %, everyone %',
       n_clinic, n_private, n_staff, n_all;
  end if;
end $$;

-- The isolation the clinic actually cares about, in both directions.
select set_config('request.jwt.claim.sub', :solo, false);
do $$
declare n_clinic int; n_private int; n_practice_clinic int;
begin
  select count(*) into n_clinic  from announcements where audience = 'clinic';
  select count(*) into n_private from announcements where audience = 'private';
  select count(*) into n_practice_clinic from practices where audience = 'clinic';
  if n_clinic = 0 and n_private = 1 and n_practice_clinic = 0
  then raise notice 'PASS: a one-on-one client sees their own content and none of the clinic''s';
  else raise notice 'FAIL: one-on-one saw clinic %, private %, clinic practices %',
       n_clinic, n_private, n_practice_clinic;
  end if;
end $$;

-- A parent inherits their own athlete's view, not the other programme's.
select set_config('request.jwt.claim.sub', :parent, false);
do $$
declare n_clinic int; n_private int; n_staff int;
begin
  select count(*) into n_clinic  from announcements where audience = 'clinic';
  select count(*) into n_private from announcements where audience = 'private';
  select count(*) into n_staff   from announcements where audience = 'coaches';
  if n_clinic = 1 and n_private = 0 and n_staff = 0
  then raise notice 'PASS: a parent sees exactly what their own athlete sees';
  else raise notice 'FAIL: parent saw clinic %, private %, staff %', n_clinic, n_private, n_staff;
  end if;
end $$;

-- Staff see everything, including what is addressed only to them.
select set_config('request.jwt.claim.sub', :coach, false);
do $$
declare n int;
begin
  select count(*) into n from announcements
   where id in ('d0000000-0000-0000-0000-000000000001',
                'd0000000-0000-0000-0000-000000000002',
                'd0000000-0000-0000-0000-000000000003',
                'd0000000-0000-0000-0000-000000000004');
  if n = 4 then raise notice 'PASS: staff see every audience including their own';
  else raise notice 'FAIL: coach saw % of 4 announcements', n;
  end if;
end $$;

-- Parent-entered training logs.
reset role;
insert into training_plans (id, name, created_by)
values ('d0000000-0000-0000-0000-000000000021', 'Summer base', :coach);
insert into workouts (id, plan_id, week_number, day_of_week, title)
values ('d0000000-0000-0000-0000-000000000022',
        'd0000000-0000-0000-0000-000000000021', 1, 1, 'Easy 4 miles');

set role authenticated;
select set_config('request.jwt.claim.sub', :parent, false);
do $$
begin
  insert into workout_logs (athlete_id, workout_id, logged_on, distance_miles)
  values ('22222222-2222-2222-2222-222222222222',
          'd0000000-0000-0000-0000-000000000022', current_date, 4);
  raise notice 'PASS: a parent can log a run for their own athlete';
exception when others then
  raise notice 'FAIL: parent could not log for their athlete (%)', sqlerrm;
end $$;

-- Attribution is stamped server-side, so it cannot be passed off as the athlete's.
reset role;
do $$
declare v_by uuid;
begin
  select logged_by into v_by from workout_logs
   where athlete_id = '22222222-2222-2222-2222-222222222222'
     and workout_id = 'd0000000-0000-0000-0000-000000000022';
  if v_by = '33333333-3333-3333-3333-333333333333'
  then raise notice 'PASS: the log records the parent who entered it';
  else raise notice 'FAIL: logged_by was % rather than the parent', coalesce(v_by::text, 'null');
  end if;
end $$;

-- Someone else's parent must not be able to write into an athlete's log.
set role authenticated;
select set_config('request.jwt.claim.sub', :newparent, false);
do $$
begin
  insert into workout_logs (athlete_id, logged_on, distance_miles)
  values ('22222222-2222-2222-2222-222222222222', current_date, 99);
  raise notice 'FAIL: an unrelated parent logged a run for another athlete';
exception when others then
  raise notice 'PASS: an unrelated parent cannot log for another athlete (%)', sqlerrm;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- One-on-one isolation between private clients (0013).
--
-- solo (Lena) and solo2 (Maya) are both one-on-one clients. They pay for
-- individual coaching and have no connection to each other, so content for one
-- must never reach the other — the failure the single 'private' bucket had.
-- ---------------------------------------------------------------------------

reset role;

\set solo2 '''dddddddd-dddd-dddd-dddd-dddddddddddd'''
\set soloparent '''dddddddd-1111-1111-1111-111111111111'''
insert into auth.users (id) values (:solo2), (:soloparent);
insert into profiles (id, full_name, role) values
  (:solo2, 'Maya Ellis', 'private_client'),
  (:soloparent, 'Jo Marsh', 'parent');
insert into guardian_links (athlete_id, guardian_id) values (:solo, :soloparent);

insert into announcements (id, author_id, title, body, audience, audience_athlete_id, published_at) values
  ('e0000000-0000-0000-0000-000000000001', :coach, 'For Lena', 'x', 'private', :solo,  now()),
  ('e0000000-0000-0000-0000-000000000002', :coach, 'For Maya', 'x', 'private', :solo2, now());

insert into practices (id, starts_at, location_name, created_by, audience, audience_athlete_id)
values ('e0000000-0000-0000-0000-000000000011', now() + interval '2 days',
        'Track — Lena only', :coach, 'private', :solo);

set role authenticated;

select set_config('request.jwt.claim.sub', :solo, false);
do $$
declare n_mine int; n_theirs int; n_practice int;
begin
  select count(*) into n_mine   from announcements where id = 'e0000000-0000-0000-0000-000000000001';
  select count(*) into n_theirs from announcements where id = 'e0000000-0000-0000-0000-000000000002';
  select count(*) into n_practice from practices where id = 'e0000000-0000-0000-0000-000000000011';
  if n_mine = 1 and n_theirs = 0 and n_practice = 1
  then raise notice 'PASS: a one-on-one client sees their own content and not another client''s';
  else raise notice 'FAIL: mine %, theirs %, practice %', n_mine, n_theirs, n_practice;
  end if;
end $$;

select set_config('request.jwt.claim.sub', :solo2, false);
do $$
declare n_mine int; n_theirs int; n_practice int;
begin
  select count(*) into n_mine   from announcements where id = 'e0000000-0000-0000-0000-000000000002';
  select count(*) into n_theirs from announcements where id = 'e0000000-0000-0000-0000-000000000001';
  select count(*) into n_practice from practices where id = 'e0000000-0000-0000-0000-000000000011';
  if n_mine = 1 and n_theirs = 0 and n_practice = 0
  then raise notice 'PASS: the isolation holds in the other direction too';
  else raise notice 'FAIL: mine %, theirs %, practice %', n_mine, n_theirs, n_practice;
  end if;
end $$;

-- A private client's own parent still sees their athlete's content.
select set_config('request.jwt.claim.sub', :soloparent, false);
do $$
declare n_mine int; n_theirs int;
begin
  select count(*) into n_mine   from announcements where id = 'e0000000-0000-0000-0000-000000000001';
  select count(*) into n_theirs from announcements where id = 'e0000000-0000-0000-0000-000000000002';
  if n_mine = 1 and n_theirs = 0
  then raise notice 'PASS: a one-on-one client''s parent sees their athlete''s content and no other client''s';
  else raise notice 'FAIL: parent saw mine %, theirs %', n_mine, n_theirs;
  end if;
end $$;

-- And a clinic athlete sees neither.
select set_config('request.jwt.claim.sub', :newathlete, false);
do $$
declare n int;
begin
  select count(*) into n from announcements
   where id in ('e0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000002');
  if n = 0 then raise notice 'PASS: a clinic athlete sees no one-on-one content at all';
  else raise notice 'FAIL: a clinic athlete saw % private announcements', n;
  end if;
end $$;

-- A push for one client must not reach the other.
reset role;
update profiles set push_token = 'ExponentPushToken[maya]',
       notification_prefs = '{"announcements": true}'::jsonb where id = :solo2;
do $$
declare n_for_maya int; n_for_lena int;
begin
  select count(*) into n_for_maya from push_recipients('private', 'announcements',
                                     'dddddddd-dddd-dddd-dddd-dddddddddddd');
  select count(*) into n_for_lena from push_recipients('private', 'announcements',
                                     'cccccccc-cccc-cccc-cccc-cccccccccccc');
  if n_for_maya = 1 and n_for_lena = 0
  then raise notice 'PASS: a push for one client does not reach the other';
  else raise notice 'FAIL: push reach wrong (maya %, lena %)', n_for_maya, n_for_lena;
  end if;
end $$;

set role authenticated;
reset role;

-- ---------------------------------------------------------------------------
-- Learn completions (0015).
-- ---------------------------------------------------------------------------

reset role;
insert into posts (id, author_id, title, slug, body, published_at)
values ('f0000000-0000-0000-0000-000000000001', :coach, 'Warming up', 'warm-up', 'x', now());

set role authenticated;
select set_config('request.jwt.claim.sub', :athlete, false);
insert into lesson_completions (post_id, profile_id)
values ('f0000000-0000-0000-0000-000000000001', :athlete);

-- A coach can see that it was marked — that is the point of tracking it.
select set_config('request.jwt.claim.sub', :coach, false);
do $$
declare n int;
begin
  select count(*) into n from lesson_completions
   where post_id = 'f0000000-0000-0000-0000-000000000001';
  if n = 1 then raise notice 'PASS: staff can see who has worked through a session';
  else raise notice 'FAIL: coach saw % completions', n;
  end if;
end $$;

-- But cannot mark it for them, which would make the count meaningless.
do $$
begin
  insert into lesson_completions (post_id, profile_id)
  values ('f0000000-0000-0000-0000-000000000001', '55555555-5555-5555-5555-555555555555');
  raise notice 'FAIL: a coach marked a session done on an athlete''s behalf';
exception when others then
  raise notice 'PASS: only the athlete can mark their own session done (%)', sqlerrm;
end $$;

-- And another family sees nothing.
select set_config('request.jwt.claim.sub', :newathlete, false);
do $$
declare n int;
begin
  select count(*) into n from lesson_completions
   where profile_id = '22222222-2222-2222-2222-222222222222';
  if n = 0 then raise notice 'PASS: another athlete cannot see who else has read what';
  else raise notice 'FAIL: another athlete saw % completions', n;
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Push recipients (0012).
-- ---------------------------------------------------------------------------

reset role;
update profiles set push_token = 'ExponentPushToken[clinic-athlete]'
 where id = '22222222-2222-2222-2222-222222222222';
update profiles set push_token = 'ExponentPushToken[solo]',
       notification_prefs = '{"announcements": true}'::jsonb
 where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

-- Without a named athlete the audience still decides it. Two one-on-one
-- clients are subscribed by this point, and a broadcast to the programme
-- reaches both of them; the clinic athlete is not one of them.
do $$
declare n_clinic int; n_private int;
begin
  select count(*) into n_clinic from push_recipients('clinic', 'announcements');
  select count(*) into n_private from push_recipients('private', 'announcements');
  if n_clinic = 1 and n_private = 2
  then raise notice 'PASS: a push goes to the programme it was addressed to';
  else raise notice 'FAIL: recipients wrong (clinic %, private %)', n_clinic, n_private;
  end if;
end $$;

-- A category switched off means no push, even though the row stays readable.
update profiles set notification_prefs = '{"announcements": false}'::jsonb
 where id = '22222222-2222-2222-2222-222222222222';
do $$
declare n int;
begin
  select count(*) into n from push_recipients('clinic', 'announcements');
  if n = 0 then raise notice 'PASS: switching a category off stops the push';
  else raise notice 'FAIL: % recipient(s) after switching the category off', n;
  end if;
end $$;

-- The token list must not be reachable with the app's own key: it would hand
-- any signed-in athlete every family's push token.
set role authenticated;
select set_config('request.jwt.claim.sub', :athlete, false);
do $$
begin
  perform push_recipients('clinic', 'announcements');
  raise notice 'FAIL: a signed-in athlete enumerated the clinic''s push tokens';
exception when others then
  raise notice 'PASS: push tokens are not reachable with the app key (%)', sqlerrm;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Account deletion, export, and the intake-form access trail (0007).
--
-- Apple will not approve an app that creates accounts but cannot delete them,
-- so these pin the behaviour rather than just the permission.
-- ---------------------------------------------------------------------------

set role authenticated;

-- A staff read of an intake form is recorded; the family reading their own is not.
select set_config('request.jwt.claim.sub', :coach, false);
select staff_view_athlete_profile(:athlete);

select set_config('request.jwt.claim.sub', :athlete, false);
select staff_view_athlete_profile(:athlete);

reset role;
do $$
declare n_staff int; n_self int;
begin
  select count(*) into n_staff from audit_log
   where action = 'read' and record_id = '22222222-2222-2222-2222-222222222222'
     and actor_id = '11111111-1111-1111-1111-111111111111';
  select count(*) into n_self from audit_log
   where action = 'read' and record_id = '22222222-2222-2222-2222-222222222222'
     and actor_id = '22222222-2222-2222-2222-222222222222';
  if n_staff = 1 and n_self = 0
  then raise notice 'PASS: staff reads of an intake form are logged, the athlete''s own are not';
  else raise notice 'FAIL: audit trail wrong (staff %, self %)', n_staff, n_self;
  end if;
end $$;

-- An unrelated athlete cannot read the record through the logging function either.
set role authenticated;
select set_config('request.jwt.claim.sub', :newathlete, false);
do $$
begin
  perform staff_view_athlete_profile('22222222-2222-2222-2222-222222222222');
  raise notice 'FAIL: the audit wrapper leaked another athlete''s record';
exception when others then
  raise notice 'PASS: the audit wrapper still refuses an unrelated athlete (%)', sqlerrm;
end $$;

-- Export hands a family their own data and nobody else's.
select set_config('request.jwt.claim.sub', :athlete, false);
do $$
declare v jsonb;
begin
  v := export_my_data();
  if v -> 'account' ->> 'id' = '22222222-2222-2222-2222-222222222222'
     and v -> 'athlete_profile' ->> 'school' = 'Mountain Brook'
  then raise notice 'PASS: export returns the signed-in family''s own record';
  else raise notice 'FAIL: export payload wrong (%)', v;
  end if;
end $$;

-- Deleting an athlete account really removes the athlete, the intake form, the
-- personal bests and the guardian link — not just a flag.
select set_config('request.jwt.claim.sub', :athlete, false);
select delete_my_account();

reset role;
do $$
declare n_profile int; n_intake int; n_pb int; n_link int; n_user int;
begin
  select count(*) into n_profile from profiles where id = '22222222-2222-2222-2222-222222222222';
  select count(*) into n_intake from athlete_profiles where athlete_id = '22222222-2222-2222-2222-222222222222';
  select count(*) into n_pb from personal_bests where athlete_id = '22222222-2222-2222-2222-222222222222';
  select count(*) into n_link from guardian_links where athlete_id = '22222222-2222-2222-2222-222222222222';
  select count(*) into n_user from auth.users where id = '22222222-2222-2222-2222-222222222222';
  if n_profile = 0 and n_intake = 0 and n_pb = 0 and n_link = 0 and n_user = 0
  then raise notice 'PASS: deleting an account removes the profile, intake form, bests and links';
  else raise notice 'FAIL: data survived deletion (profile %, intake %, pb %, link %, user %)',
       n_profile, n_intake, n_pb, n_link, n_user;
  end if;
end $$;

-- The assistant added earlier has served his purpose. Retiring him here keeps
-- the reassignment test below about one departing coach and one heir, rather
-- than about which of several staff happens to be oldest.
-- The coach he brought on goes with him, along with the codes he issued.
delete from practices where created_by = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
delete from invite_codes where created_by = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
delete from auth.users
 where id in ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'eeeeeeee-eeee-eeee-eeee-000000000002');

-- The clinic's own records outlive a coach, and are handed to another coach
-- rather than blocking the deletion or vanishing with them.
insert into auth.users (id) values ('aaaaaaaa-1111-1111-1111-111111111111');
insert into profiles (id, full_name, role) values ('aaaaaaaa-1111-1111-1111-111111111111', 'Bela Doss', 'coach');
insert into practices (id, starts_at, location_name, created_by)
values ('bbbbbbbb-1111-1111-1111-111111111111', now() + interval '2 days', 'Jemison Trail', :coach);

set role authenticated;
select set_config('request.jwt.claim.sub', :coach, false);
select delete_my_account();

reset role;
do $$
declare v_owner uuid; n_coach int;
begin
  select created_by into v_owner from practices where id = 'bbbbbbbb-1111-1111-1111-111111111111';
  select count(*) into n_coach from profiles where id = '11111111-1111-1111-1111-111111111111';
  if v_owner = 'aaaaaaaa-1111-1111-1111-111111111111' and n_coach = 0
  then raise notice 'PASS: a departing coach''s practices pass to the remaining coach';
  else raise notice 'FAIL: reassignment wrong (owner %, coach rows %)', v_owner, n_coach;
  end if;
end $$;

-- The last coach cannot delete the clinic out from under everyone by accident.
set role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-1111-1111-1111-111111111111', false);
do $$
begin
  perform delete_my_account();
  raise notice 'FAIL: the only coach deleted themselves and orphaned the clinic';
exception when others then
  raise notice 'PASS: the only coach is told to add another coach first (%)', sqlerrm;
end $$;

-- Planned mileage ranges. The editor checks these too, but it is not the only
-- thing that can write a workout, so the table has to refuse a broken range.
reset role;

do $$
begin
  insert into workouts (plan_id, week_number, day_of_week, title,
                        distance_miles, distance_miles_max)
  values ('d0000000-0000-0000-0000-000000000021', 2, 1, 'Long run', 4, 6);
  raise notice 'PASS: a range from 4 up to 6 is accepted';
exception when others then
  raise notice 'FAIL: a valid range was refused (%)', sqlerrm;
end $$;

do $$
begin
  insert into workouts (plan_id, week_number, day_of_week, title,
                        distance_miles, distance_miles_max)
  values ('d0000000-0000-0000-0000-000000000021', 2, 2, 'Backwards', 6, 4);
  raise notice 'FAIL: a range that runs downwards was stored';
exception when others then
  raise notice 'PASS: a backwards range is refused (%)', sqlerrm;
end $$;

do $$
begin
  insert into workouts (plan_id, week_number, day_of_week, title,
                        distance_miles, distance_miles_max)
  values ('d0000000-0000-0000-0000-000000000021', 2, 3, 'Half a range', null, 6);
  raise notice 'FAIL: a far end with no near end was stored';
exception when others then
  raise notice 'PASS: half a range is refused (%)', sqlerrm;
end $$;

-- A plain single distance, and a workout with no distance at all, both still
-- write. This is the column every workout written before the change uses.
do $$
begin
  insert into workouts (plan_id, week_number, day_of_week, title, distance_miles)
  values ('d0000000-0000-0000-0000-000000000021', 2, 4, 'Easy 6', 6);
  insert into workouts (plan_id, week_number, day_of_week, title)
  values ('d0000000-0000-0000-0000-000000000021', 2, 5, 'Rest');
  raise notice 'PASS: single distances and no distance are untouched';
exception when others then
  raise notice 'FAIL: an existing shape of workout broke (%)', sqlerrm;
end $$;

reset role;

-- Removing someone from the clinic. Self-contained: by this point the original
-- head coach has deleted their own account, so this block brings its own.
reset role;
insert into auth.users (id) values
  ('f0000000-0000-0000-0000-000000000001'), ('f0000000-0000-0000-0000-000000000002'),
  ('f0000000-0000-0000-0000-000000000003'), ('f0000000-0000-0000-0000-000000000004'),
  ('f0000000-0000-0000-0000-000000000005'), ('f0000000-0000-0000-0000-000000000006'),
  ('f0000000-0000-0000-0000-000000000007'), ('f0000000-0000-0000-0000-000000000008');
insert into profiles (id, full_name, role) values
  ('f0000000-0000-0000-0000-000000000001', 'Head Coach',     'admin'),
  ('f0000000-0000-0000-0000-000000000002', 'Assistant',      'coach'),
  ('f0000000-0000-0000-0000-000000000003', 'Leaving Athlete','athlete'),
  ('f0000000-0000-0000-0000-000000000004', 'Only Parent',    'parent'),
  ('f0000000-0000-0000-0000-000000000005', 'Coach Guardian', 'coach'),
  ('f0000000-0000-0000-0000-000000000006', 'Sibling One',    'athlete'),
  ('f0000000-0000-0000-0000-000000000007', 'Sibling Two',    'athlete'),
  ('f0000000-0000-0000-0000-000000000008', 'Shared Parent',  'parent');
insert into guardian_links (athlete_id, guardian_id) values
  ('f0000000-0000-0000-0000-000000000003', 'f0000000-0000-0000-0000-000000000004'),
  ('f0000000-0000-0000-0000-000000000003', 'f0000000-0000-0000-0000-000000000005'),
  ('f0000000-0000-0000-0000-000000000006', 'f0000000-0000-0000-0000-000000000008'),
  ('f0000000-0000-0000-0000-000000000007', 'f0000000-0000-0000-0000-000000000008');
insert into invite_codes (code, role, full_name, season, family_id, created_by, redeemed_by, redeemed_at) values
  ('RMA00001', 'athlete', 'Leaving Athlete', '2026', 'f0000000-0000-0000-0000-000000000009',
   'f0000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000003', now()),
  ('RMP00001', 'parent', 'Leaving Athlete (parent)', '2026', 'f0000000-0000-0000-0000-000000000009',
   'f0000000-0000-0000-0000-000000000001', null, null);
insert into workout_logs (athlete_id, logged_on)
values ('f0000000-0000-0000-0000-000000000003', current_date);

set role authenticated;

-- An assistant may remove an athlete too (0022). A dry run proves it without
-- taking the family the head coach's tests below remove for real.
select set_config('request.jwt.claim.sub', 'f0000000-0000-0000-0000-000000000002', false);
do $$
declare n int;
begin
  select count(*) into n from remove_from_clinic('f0000000-0000-0000-0000-000000000003', true);
  if n = 2 then raise notice 'PASS: an assistant coach can remove an athlete';
  else raise notice 'FAIL: an assistant''s dry run named % people', n;
  end if;
exception when others then
  raise notice 'FAIL: an assistant coach could not remove an athlete (%)', sqlerrm;
end $$;

select set_config('request.jwt.claim.sub', 'f0000000-0000-0000-0000-000000000006', false);
do $$
begin
  perform remove_from_clinic('f0000000-0000-0000-0000-000000000003');
  raise notice 'FAIL: an athlete removed another athlete';
exception when others then
  raise notice 'PASS: an athlete cannot remove anyone (%)', sqlerrm;
end $$;

select set_config('request.jwt.claim.sub', 'f0000000-0000-0000-0000-000000000001', false);
do $$
declare n int; names text;
begin
  select count(*), string_agg(person_name, ', ')
    into n, names
    from remove_from_clinic('f0000000-0000-0000-0000-000000000003', true);
  if n = 2 and names = 'Leaving Athlete, Only Parent'
     and (select count(*) from profiles where id::text like 'f0000000-%') = 8
  then raise notice 'PASS: a dry run names the athlete and their only parent, and removes nobody';
  else raise notice 'FAIL: dry run wrong (% rows: %)', n, names;
  end if;
end $$;

do $$
begin
  perform remove_from_clinic('f0000000-0000-0000-0000-000000000002');
  raise notice 'FAIL: a coach was removed through the roster';
exception when others then
  raise notice 'PASS: staff cannot be removed through the roster (%)', sqlerrm;
end $$;

do $$
begin
  perform remove_from_clinic('f0000000-0000-0000-0000-000000000008');
  raise notice 'FAIL: a parent was removed directly through the roster';
exception when others then
  raise notice 'PASS: only athletes are removed directly (%)', sqlerrm;
end $$;

select count(*) from remove_from_clinic('f0000000-0000-0000-0000-000000000003');

reset role;
do $$
begin
  if not exists (select 1 from auth.users where id = 'f0000000-0000-0000-0000-000000000003')
     and not exists (select 1 from profiles where id = 'f0000000-0000-0000-0000-000000000004')
     and not exists (select 1 from workout_logs where athlete_id = 'f0000000-0000-0000-0000-000000000003')
  then raise notice 'PASS: the athlete, their training, and their only parent are gone';
  else raise notice 'FAIL: something of the removed family is left behind';
  end if;

  if exists (select 1 from profiles where id = 'f0000000-0000-0000-0000-000000000005' and role = 'coach')
  then raise notice 'PASS: a coach who was also the guardian was not removed';
  else raise notice 'FAIL: removing an athlete took a coach with them';
  end if;

  if not exists (select 1 from invite_codes where code = 'RMP00001')
  then raise notice 'PASS: the family''s unused parent code was cancelled';
  else raise notice 'FAIL: an unused code for a removed family can still be redeemed';
  end if;

  if (select count(*) from audit_log
       where action = 'remove_from_clinic'
         and actor_id = 'f0000000-0000-0000-0000-000000000001') = 2
  then raise notice 'PASS: each removal is on the audit log against the head coach';
  else raise notice 'FAIL: removal not audited';
  end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', 'f0000000-0000-0000-0000-000000000001', false);
select count(*) from remove_from_clinic('f0000000-0000-0000-0000-000000000006');

reset role;
do $$
begin
  if exists (select 1 from profiles where id = 'f0000000-0000-0000-0000-000000000008')
     and exists (select 1 from guardian_links
                  where guardian_id = 'f0000000-0000-0000-0000-000000000008'
                    and athlete_id = 'f0000000-0000-0000-0000-000000000007')
  then raise notice 'PASS: a parent with another athlete in the clinic keeps their access';
  else raise notice 'FAIL: a shared parent was removed with one of their athletes';
  end if;
end $$;

reset role;

-- Deleting unused codes: any member of staff.
insert into invite_codes (code, role, full_name, season, family_id, created_by) values
  ('DEL00001', 'athlete', 'Never Joined', '2026', 'f0000000-0000-0000-0000-000000000010',
   'f0000000-0000-0000-0000-000000000001'),
  ('DEL00002', 'parent', 'Never Joined (parent)', '2026', 'f0000000-0000-0000-0000-000000000010',
   'f0000000-0000-0000-0000-000000000001');

set role authenticated;
select set_config('request.jwt.claim.sub', 'f0000000-0000-0000-0000-000000000002', false);
delete from invite_codes where code = 'DEL00001' and redeemed_at is null;
select set_config('request.jwt.claim.sub', 'f0000000-0000-0000-0000-000000000001', false);
delete from invite_codes where code = 'DEL00002' and redeemed_at is null;
reset role;
do $$
begin
  if not exists (select 1 from invite_codes where code in ('DEL00001', 'DEL00002'))
  then raise notice 'PASS: the head coach and an assistant can both delete unused codes';
  else raise notice 'FAIL: staff could not delete unused codes';
  end if;
end $$;

-- Map addresses on practices: staff set them, and a paragraph is refused.
set role authenticated;
select set_config('request.jwt.claim.sub', 'f0000000-0000-0000-0000-000000000001', false);
do $$
declare v_address text;
begin
  insert into practices (starts_at, location_name, map_address, created_by)
  values (now() + interval '3 days', 'Jemison Trail', '3700 Mountain Brook Pkwy, Mountain Brook, AL',
          'f0000000-0000-0000-0000-000000000001')
  returning map_address into v_address;
  if v_address like '3700%'
  then raise notice 'PASS: a coach can post a practice with a map address';
  else raise notice 'FAIL: the map address was not saved';
  end if;
exception when others then
  raise notice 'FAIL: a coach could not post a practice with a map address (%)', sqlerrm;
end $$;

do $$
begin
  insert into practices (starts_at, location_name, map_address, created_by)
  values (now() + interval '3 days', 'Too long', repeat('x', 501),
          'f0000000-0000-0000-0000-000000000001');
  raise notice 'FAIL: a 501-character map address was accepted';
exception when check_violation then
  raise notice 'PASS: an overlong map address is refused';
end $$;

reset role;

-- A parent with two children in the clinic adds the second with its parent code.
insert into auth.users (id) values
  ('b0000000-0000-0000-0000-000000000001'),  -- parent
  ('b0000000-0000-0000-0000-000000000002'),  -- first child
  ('b0000000-0000-0000-0000-000000000003'),  -- second child
  ('b0000000-0000-0000-0000-000000000004');  -- third child, signs in late
insert into invite_codes (code, role, full_name, season, family_id, created_by) values
  ('SIB1ATH1', 'athlete', 'Kid One',         '2026', 'b1000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000001'),
  ('SIB1PAR1', 'parent',  'Kid One (parent)', '2026', 'b1000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000001'),
  ('SIB2ATH1', 'athlete', 'Kid Two',         '2026', 'b1000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-000000000001'),
  ('SIB2PAR1', 'parent',  'Kid Two (parent)', '2026', 'b1000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-000000000001'),
  ('SIB3ATH1', 'athlete', 'Kid Three',       '2026', 'b1000000-0000-0000-0000-000000000003', 'f0000000-0000-0000-0000-000000000001'),
  ('SIB3PAR1', 'parent',  'Kid Three (parent)', '2026', 'b1000000-0000-0000-0000-000000000003', 'f0000000-0000-0000-0000-000000000001'),
  ('SIB4ATH1', 'athlete', 'Kid Four',        '2026', 'b1000000-0000-0000-0000-000000000004', 'f0000000-0000-0000-0000-000000000001'),
  ('SIB4PAR1', 'parent',  'Kid Four (parent)', '2026', 'b1000000-0000-0000-0000-000000000004', 'f0000000-0000-0000-0000-000000000001');

set role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000002', false);
select redeem_invite_code('SIB1ATH1');
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000003', false);
select redeem_invite_code('SIB2ATH1');
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', false);
select redeem_invite_code('SIB1PAR1');

do $$
declare v_linked text;
begin
  v_linked := add_athlete_to_family('  sib2par1 ');
  if v_linked = 'linked'
     and can_view_athlete(auth.uid(), 'b0000000-0000-0000-0000-000000000002')
     and can_view_athlete(auth.uid(), 'b0000000-0000-0000-0000-000000000003')
  then raise notice 'PASS: a parent adds their second child with its parent code';
  else raise notice 'FAIL: second child not linked (returned %)', v_linked;
  end if;
exception when others then
  raise notice 'FAIL: adding a second child failed (%)', sqlerrm;
end $$;

-- A child who has not signed in yet is linked once they do.
do $$
declare v_linked text;
begin
  v_linked := add_athlete_to_family('SIB3PAR1');
  if v_linked = 'pending'
  then raise notice 'PASS: a code for a child not yet signed in is accepted, with nothing linked yet';
  else raise notice 'FAIL: expected nothing linked yet, got %', v_linked;
  end if;
end $$;
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000004', false);
select redeem_invite_code('SIB3ATH1');
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', false);
do $$
begin
  if can_view_athlete(auth.uid(), 'b0000000-0000-0000-0000-000000000004')
  then raise notice 'PASS: the late child is linked when they redeem their own code';
  else raise notice 'FAIL: the late child was never linked to the parent';
  end if;
end $$;

-- An athlete code from a family whose parent code this parent does not hold
-- is someone else's child: refused, and left unused.
do $$
begin
  perform add_athlete_to_family('SIB4ATH1');
  raise notice 'FAIL: a parent claimed another family''s child';
exception when others then
  raise notice 'PASS: athlete code from another family refused (%)', sqlerrm;
end $$;

-- A used code, and anyone who is not a parent, are refused.
do $$
begin
  perform add_athlete_to_family('SIB2PAR1');
  raise notice 'FAIL: a used parent code was accepted again';
exception when others then
  raise notice 'PASS: used parent code rejected (%)', sqlerrm;
end $$;

select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000002', false);
do $$
begin
  perform add_athlete_to_family('SIB4PAR1');
  raise notice 'FAIL: an athlete linked themselves to another family';
exception when others then
  raise notice 'PASS: only a parent account can add another athlete (%)', sqlerrm;
end $$;

reset role;
do $$
begin
  if (select redeemed_at from invite_codes where code = 'SIB4ATH1') is null
     and (select redeemed_at from invite_codes where code = 'SIB4PAR1') is null
     and (select role from profiles where id = 'b0000000-0000-0000-0000-000000000001') = 'parent'
     and (select count(*) from guardian_links where guardian_id = 'b0000000-0000-0000-0000-000000000001') = 3
  then raise notice 'PASS: refused codes stay unused, and the parent is still a parent with three links';
  else raise notice 'FAIL: refused codes or the parent''s account changed';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Claiming a runner who has a phone, and setting up one who has not.
-- ---------------------------------------------------------------------------
insert into auth.users (id) values
  ('b0000000-0000-0000-0000-000000000005'),  -- parent whose runner has a phone
  ('b0000000-0000-0000-0000-000000000006'),  -- that runner
  ('b0000000-0000-0000-0000-000000000007'),  -- parent whose runner has no phone
  ('b0000000-0000-0000-0000-000000000008');  -- an unrelated parent
insert into invite_codes (code, role, full_name, season, family_id, created_by) values
  ('PHN1ATH1', 'athlete', 'Has Phone',          '2026', 'b2000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000001'),
  ('PHN1PAR1', 'parent',  'Has Phone (parent)', '2026', 'b2000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000001'),
  ('NOP1ATH1', 'athlete', 'No Phone',           '2026', 'b2000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-000000000001'),
  ('NOP1PAR1', 'parent',  'No Phone (parent)',  '2026', 'b2000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-000000000001'),
  ('OTH1ATH1', 'athlete', 'Other Kid',          '2026', 'b2000000-0000-0000-0000-000000000003', 'f0000000-0000-0000-0000-000000000001'),
  ('OTH1PAR1', 'parent',  'Other (parent)',     '2026', 'b2000000-0000-0000-0000-000000000003', 'f0000000-0000-0000-0000-000000000001');

set role authenticated;

-- The parent signs in first and types their runner's athlete code before the
-- runner has opened the app. It must not use the code up.
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000005', false);
select redeem_invite_code('PHN1PAR1');
do $$
declare v_result text;
begin
  v_result := add_athlete_to_family('PHN1ATH1');
  if v_result = 'pending'
  then raise notice 'PASS: claiming before the runner signs in waits, and says so';
  else raise notice 'FAIL: early claim returned %', v_result;
  end if;
end $$;

-- The runner can still sign in with their own code on their own phone.
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000006', false);
do $$
begin
  perform redeem_invite_code('PHN1ATH1');
  if (select role from profiles where id = auth.uid()) = 'athlete'
     and not (select managed from profiles where id = auth.uid())
  then raise notice 'PASS: the runner still signs in with their own code after an early claim';
  else raise notice 'FAIL: the runner''s account is wrong after an early claim';
  end if;
exception when others then
  raise notice 'FAIL: an early claim locked the runner out (%)', sqlerrm;
end $$;

select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000005', false);
do $$
declare v_result text;
begin
  v_result := add_athlete_to_family('phn1ath1');
  if v_result = 'linked'
     and can_view_athlete(auth.uid(), 'b0000000-0000-0000-0000-000000000006')
  then raise notice 'PASS: the parent claims their runner with the athlete code';
  else raise notice 'FAIL: claim after sign-in returned %', v_result;
  end if;
exception when others then
  raise notice 'FAIL: claiming a signed-in runner failed (%)', sqlerrm;
end $$;

-- Another family's athlete code claims nothing.
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000008', false);
select redeem_invite_code('OTH1PAR1');
do $$
begin
  perform add_athlete_to_family('PHN1ATH1');
  raise notice 'FAIL: a parent claimed another family''s runner';
exception when others then
  raise notice 'PASS: another family''s athlete code is refused (%)', sqlerrm;
end $$;

-- A runner without a phone: the parent sees their name, and sets them up.
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000007', false);
select redeem_invite_code('NOP1PAR1');
do $$
begin
  if (select count(*) from my_runners_to_set_up()) = 1
     and (select runner_name from my_runners_to_set_up()) = 'No Phone'
  then raise notice 'PASS: a parent sees their own runner waiting to be set up';
  else raise notice 'FAIL: runners to set up were wrong';
  end if;
end $$;

do $$
declare v_kid uuid;
begin
  v_kid := set_up_runner(
    (select family_id from my_runners_to_set_up()), '  Nolan Phone-Free  ');
  if can_view_athlete(auth.uid(), v_kid)
     and (select role from profiles where id = v_kid) = 'athlete'
     and (select managed from profiles where id = v_kid)
     and (select full_name from profiles where id = v_kid) = 'Nolan Phone-Free'
     and (select count(*) from my_runners_to_set_up()) = 0
     and (select role from profiles where id = auth.uid()) = 'parent'
  then raise notice 'PASS: a parent sets up a runner without a phone by name';
  else raise notice 'FAIL: the runner without a phone was not set up right';
  end if;
exception when others then
  raise notice 'FAIL: setting up a runner without a phone failed (%)', sqlerrm;
end $$;

do $$
begin
  perform set_up_runner('b2000000-0000-0000-0000-000000000002', 'Again');
  raise notice 'FAIL: the same runner was set up twice';
exception when others then
  raise notice 'PASS: a runner cannot be set up twice (%)', sqlerrm;
end $$;

-- The managed runner's training belongs to them, and the parent can log it.
do $$
declare v_kid uuid;
begin
  select athlete_id into v_kid from guardian_links where guardian_id = auth.uid();
  insert into workout_logs (athlete_id, logged_on, distance_miles) values (v_kid, current_date, 3);
  raise notice 'PASS: a parent logs a run for the runner they manage';
exception when others then
  raise notice 'FAIL: parent could not log for their managed runner (%)', sqlerrm;
end $$;

-- The parent completes their managed runner's profile, name included.
do $$
declare v_kid uuid;
begin
  select athlete_id into v_kid from guardian_links where guardian_id = auth.uid();
  perform update_managed_runner(v_kid, '  Nolan P. Free ');
  insert into athlete_profiles (athlete_id, school, grade) values (v_kid, 'Mountain Brook', '8th');
  if (select full_name from profiles where id = v_kid) = 'Nolan P. Free'
     and (select onboarded_at from profiles where id = v_kid) is not null
     and (select school from athlete_profiles where athlete_id = v_kid) = 'Mountain Brook'
  then raise notice 'PASS: a parent fills in their managed runner''s profile and name';
  else raise notice 'FAIL: the managed runner''s profile was not saved';
  end if;
exception when others then
  raise notice 'FAIL: filling in a managed runner''s profile failed (%)', sqlerrm;
end $$;

-- Another parent sees nothing to set up in this family, and cannot set one up.
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000008', false);
do $$
begin
  perform set_up_runner('b2000000-0000-0000-0000-000000000002', 'Not Mine');
  raise notice 'FAIL: a parent set up a runner in another family';
exception when others then
  if (select count(*) from my_runners_to_set_up()
       where family_id = 'b2000000-0000-0000-0000-000000000002') = 0
  then raise notice 'PASS: another family''s runner cannot be seen or set up (%)', sqlerrm;
  else raise notice 'FAIL: another family''s runner was listed';
  end if;
end $$;

do $$
begin
  perform update_managed_runner(
    (select id from profiles where full_name = 'Nolan P. Free'), 'Renamed By Stranger');
  raise notice 'FAIL: a stranger renamed someone else''s runner';
exception when others then
  raise notice 'PASS: only the managing parent can rename a runner (%)', sqlerrm;
end $$;

select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000005', false);
do $$
begin
  perform update_managed_runner('b0000000-0000-0000-0000-000000000006', 'Parent Override');
  raise notice 'FAIL: a parent renamed a runner who has their own phone';
exception when others then
  raise notice 'PASS: a runner with a phone keeps charge of their own name (%)', sqlerrm;
end $$;

-- An athlete is not a parent: they set up nobody.
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000006', false);
do $$
begin
  perform set_up_runner('b2000000-0000-0000-0000-000000000003', 'Sneaky');
  raise notice 'FAIL: an athlete set up a runner';
exception when others then
  raise notice 'PASS: only a parent sets up a runner (%)', sqlerrm;
end $$;

-- Coaches see the managed runner on the roster like anyone else.
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', 'f0000000-0000-0000-0000-000000000001', false);
do $$
begin
  if exists (select 1 from profiles where full_name = 'Nolan P. Free' and managed)
  then raise notice 'PASS: coaches see a runner without a phone on the roster';
  else raise notice 'FAIL: coaches cannot see the runner without a phone';
  end if;
end $$;

-- Deleting the parent's account takes the runner only they managed.
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000007', false);
create temp table managed_kid as select athlete_id as id from guardian_links where guardian_id = auth.uid();
select delete_my_account();
reset role;
do $$
begin
  if not exists (select 1 from profiles where id = (select id from managed_kid))
     and not exists (select 1 from auth.users where id = (select id from managed_kid))
     and not exists (select 1 from profiles where id = 'b0000000-0000-0000-0000-000000000007')
  then raise notice 'PASS: a managed runner is deleted with the last parent who managed them';
  else raise notice 'FAIL: a managed runner was left behind with no parent';
  end if;
end $$;

reset role;

-- Meeting-time notifications (0023): every family with meeting notifications
-- on, never staff, and only once per sitting of adding times.
insert into auth.users (id) values
  ('d1000000-0000-0000-0000-000000000001'), ('d1000000-0000-0000-0000-000000000002'),
  ('d1000000-0000-0000-0000-000000000003'), ('d1000000-0000-0000-0000-000000000004'),
  ('d1000000-0000-0000-0000-000000000005');
insert into profiles (id, full_name, role, push_token, notification_prefs) values
  ('d1000000-0000-0000-0000-000000000001', 'Slot Coach',   'admin',   'ExponentPushToken[coach]',  '{"meetings": true}'),
  ('d1000000-0000-0000-0000-000000000002', 'Slot Runner',  'athlete', 'ExponentPushToken[runner]', '{"meetings": true}'),
  ('d1000000-0000-0000-0000-000000000003', 'Slot Parent',  'parent',  'ExponentPushToken[parent]', '{"meetings": true}'),
  ('d1000000-0000-0000-0000-000000000004', 'Quiet Runner', 'athlete', 'ExponentPushToken[quiet]',  '{"meetings": false}'),
  ('d1000000-0000-0000-0000-000000000005', 'No Phone Yet', 'athlete', null,                        '{"meetings": true}');
-- Created on a day of their own, clear of the slots earlier tests made today.
insert into meeting_slots (id, starts_at, created_by, created_at) values
  ('d2000000-0000-0000-0000-000000000001', now() + interval '3 days', 'd1000000-0000-0000-0000-000000000001', now() + interval '1 day'),
  ('d2000000-0000-0000-0000-000000000002', now() + interval '3 days', 'd1000000-0000-0000-0000-000000000001', now() + interval '1 day 5 minutes'),
  ('d2000000-0000-0000-0000-000000000003', now() + interval '4 days', 'd1000000-0000-0000-0000-000000000001', now() + interval '1 day 2 hours');

do $$
declare names text;
begin
  select string_agg(p.full_name, ', ' order by p.full_name) into names
    from meeting_slot_recipients('d2000000-0000-0000-0000-000000000001') r
    join profiles p on p.id = r.profile_id
   where p.id::text like 'd1000000-%';
  if names = 'Slot Parent, Slot Runner'
  then raise notice 'PASS: new meeting times reach families with meeting notifications on, not staff';
  else raise notice 'FAIL: meeting time recipients were %', names;
  end if;

  if not exists (select 1 from meeting_slot_recipients('d2000000-0000-0000-0000-000000000002'))
  then raise notice 'PASS: a second time added in the same sitting sends nothing';
  else raise notice 'FAIL: every meeting time in a sitting sent its own notification';
  end if;

  if exists (select 1 from meeting_slot_recipients('d2000000-0000-0000-0000-000000000003'))
  then raise notice 'PASS: times added later, in a new sitting, notify again';
  else raise notice 'FAIL: a new sitting of meeting times sent nothing';
  end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', 'd1000000-0000-0000-0000-000000000002', false);
do $$
begin
  perform meeting_slot_recipients('d2000000-0000-0000-0000-000000000003');
  raise notice 'FAIL: a signed-in user listed push tokens';
exception when others then
  raise notice 'PASS: a signed-in user cannot list push tokens for meeting times (%)', sqlerrm;
end $$;

reset role;

-- Training notifications (0024): the runners on a plan and their parents, at
-- most once in 30 minutes, with being assigned counting as the first.
insert into auth.users (id) values
  ('d3000000-0000-0000-0000-000000000001'), ('d3000000-0000-0000-0000-000000000002'),
  ('d3000000-0000-0000-0000-000000000003'), ('d3000000-0000-0000-0000-000000000004'),
  ('d3000000-0000-0000-0000-000000000005');
insert into profiles (id, full_name, role, push_token, notification_prefs) values
  ('d3000000-0000-0000-0000-000000000001', 'Plan Coach',    'admin',   'ExponentPushToken[plancoach]', '{"workouts": true}'),
  ('d3000000-0000-0000-0000-000000000002', 'Plan Runner',   'athlete', 'ExponentPushToken[planrun]',   '{"workouts": true}'),
  ('d3000000-0000-0000-0000-000000000003', 'Plan Parent',   'parent',  'ExponentPushToken[planpar]',   '{"workouts": true}'),
  ('d3000000-0000-0000-0000-000000000004', 'Muted Runner',  'athlete', 'ExponentPushToken[planmute]',  '{"workouts": false}'),
  ('d3000000-0000-0000-0000-000000000005', 'Not On Plan',   'athlete', 'ExponentPushToken[planoff]',   '{"workouts": true}');
insert into guardian_links (athlete_id, guardian_id)
values ('d3000000-0000-0000-0000-000000000002', 'd3000000-0000-0000-0000-000000000003');
insert into training_plans (id, name, created_by)
values ('d4000000-0000-0000-0000-000000000001', 'Winter Base', 'd3000000-0000-0000-0000-000000000001');
insert into plan_assignments (id, plan_id, athlete_id, starts_on, assigned_by) values
  ('d5000000-0000-0000-0000-000000000001', 'd4000000-0000-0000-0000-000000000001',
   'd3000000-0000-0000-0000-000000000002', current_date, 'd3000000-0000-0000-0000-000000000001'),
  ('d5000000-0000-0000-0000-000000000002', 'd4000000-0000-0000-0000-000000000001',
   'd3000000-0000-0000-0000-000000000004', current_date, 'd3000000-0000-0000-0000-000000000001');

do $$
declare names text;
begin
  select string_agg(p.full_name, ', ' order by p.full_name) into names
    from assignment_recipients('d5000000-0000-0000-0000-000000000001') r
    join profiles p on p.id = r.profile_id;
  if names = 'Plan Parent, Plan Runner'
  then raise notice 'PASS: assigning a plan tells that runner and their parent';
  else raise notice 'FAIL: assignment recipients were %', names;
  end if;

  if not exists (select 1 from workout_recipients('d4000000-0000-0000-0000-000000000001'))
  then raise notice 'PASS: editing the plan right after assigning it sends nothing more';
  else raise notice 'FAIL: a runner was told twice within 30 minutes';
  end if;

  update plan_notices set sent_at = now() - interval '1 hour'
   where plan_id = 'd4000000-0000-0000-0000-000000000001';
  select string_agg(p.full_name, ', ' order by p.full_name) into names
    from workout_recipients('d4000000-0000-0000-0000-000000000001') r
    join profiles p on p.id = r.profile_id;
  if names = 'Plan Parent, Plan Runner'
  then raise notice 'PASS: a later change tells the runners on the plan and their parents, not others';
  else raise notice 'FAIL: workout update recipients were %', names;
  end if;

  if not exists (select 1 from workout_recipients('d4000000-0000-0000-0000-000000000001'))
  then raise notice 'PASS: a run of edits sends one notification, not one each';
  else raise notice 'FAIL: every workout edit sent its own notification';
  end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000002', false);
do $$
begin
  perform workout_recipients('d4000000-0000-0000-0000-000000000001');
  raise notice 'FAIL: a signed-in user listed training push tokens';
exception when others then
  raise notice 'PASS: a signed-in user cannot list training push tokens (%)', sqlerrm;
end $$;

do $$
declare n int;
begin
  select count(*) into n from plan_notices;
  if n = 0 then raise notice 'PASS: the notice log is closed to the app';
  else raise notice 'FAIL: a signed-in user read % notice rows', n;
  end if;
end $$;

reset role;

-- Pace groups (0025): a coach sets 1 to 5 on an assignment, nothing else, and
-- the runner reads their own.
set role authenticated;
select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000001', false);
update plan_assignments set pace_group = 3 where id = 'd5000000-0000-0000-0000-000000000001';
do $$
begin
  update plan_assignments set pace_group = 6 where id = 'd5000000-0000-0000-0000-000000000001';
  raise notice 'FAIL: a pace group outside 1 to 5 was accepted';
exception when others then
  raise notice 'PASS: pace groups run from 1 to 5 (%)', sqlerrm;
end $$;

select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000002', false);
update plan_assignments set pace_group = 1 where id = 'd5000000-0000-0000-0000-000000000001';
do $$
begin
  if (select pace_group from plan_assignments where id = 'd5000000-0000-0000-0000-000000000001') = 3
  then raise notice 'PASS: a runner sees their pace group and cannot change it';
  else raise notice 'FAIL: a runner could not see, or changed, their pace group';
  end if;
end $$;

reset role;

-- Splits (0026): a coach sets reps on a workout; a runner logs rep times in
-- seconds, all present and positive.
reset role;
insert into workouts (id, plan_id, week_number, day_of_week, title, split_count, split_label)
values ('d6000000-0000-0000-0000-000000000001', 'd4000000-0000-0000-0000-000000000001',
        1, 2, '6 x 800m', 6, '800m');

set role authenticated;
select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000002', false);
do $$
begin
  insert into workout_logs (athlete_id, workout_id, logged_on, distance_miles, duration_seconds, split_seconds)
  values ('d3000000-0000-0000-0000-000000000002', 'd6000000-0000-0000-0000-000000000001',
          current_date, 5, 2400, array[165, 164, 166, 163, 162, 160]);
  raise notice 'PASS: a runner logs their splits';
exception when others then
  raise notice 'FAIL: a runner could not log splits (%)', sqlerrm;
end $$;

do $$
begin
  insert into workout_logs (athlete_id, workout_id, logged_on, split_seconds)
  values ('d3000000-0000-0000-0000-000000000002', 'd6000000-0000-0000-0000-000000000001',
          current_date, array[165, null, 166]);
  raise notice 'FAIL: a split with a gap in it was saved';
exception when others then
  raise notice 'PASS: splits cannot have gaps (%)', sqlerrm;
end $$;

do $$
begin
  insert into workout_logs (athlete_id, workout_id, logged_on, split_seconds)
  values ('d3000000-0000-0000-0000-000000000002', 'd6000000-0000-0000-0000-000000000001',
          current_date, array[165, 0]);
  raise notice 'FAIL: a split of no time was saved';
exception when others then
  raise notice 'PASS: every split is a positive time (%)', sqlerrm;
end $$;

do $$
begin
  update workouts set split_count = 3 where id = 'd6000000-0000-0000-0000-000000000001';
  if (select split_count from workouts where id = 'd6000000-0000-0000-0000-000000000001') = 6
  then raise notice 'PASS: a runner cannot change a workout''s splits';
  else raise notice 'FAIL: a runner changed a workout''s splits';
  end if;
end $$;

reset role;
do $$
begin
  update workouts set split_count = 31 where id = 'd6000000-0000-0000-0000-000000000001';
  raise notice 'FAIL: a workout was given 31 splits';
exception when others then
  raise notice 'PASS: a workout has at most 30 splits (%)', sqlerrm;
end $$;

-- Ladders (0027): a distance per rep, exactly one for each.
reset role;
do $$
begin
  update workouts set split_count = 5, split_label = null,
                      split_labels = array['400', '800', '1200', '800', '400']
   where id = 'd6000000-0000-0000-0000-000000000001';
  raise notice 'PASS: a workout can be a ladder with a distance for each rep';
exception when others then
  raise notice 'FAIL: a ladder could not be saved (%)', sqlerrm;
end $$;

do $$
begin
  update workouts set split_labels = array['400', '800']
   where id = 'd6000000-0000-0000-0000-000000000001';
  raise notice 'FAIL: a ladder with fewer distances than reps was saved';
exception when others then
  raise notice 'PASS: a ladder names every rep, no more and no fewer (%)', sqlerrm;
end $$;

-- Plan start date (0028): a coach sets the week 1 Monday on the plan and moves
-- everyone on it; a runner can do neither.
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000001', false);
update training_plans set starts_on = '2026-11-16' where id = 'd4000000-0000-0000-0000-000000000001';
update plan_assignments set starts_on = '2026-11-16' where plan_id = 'd4000000-0000-0000-0000-000000000001';
do $$
begin
  if (select starts_on from training_plans where id = 'd4000000-0000-0000-0000-000000000001') = '2026-11-16'
     and not exists (select 1 from plan_assignments
                      where plan_id = 'd4000000-0000-0000-0000-000000000001'
                        and starts_on <> '2026-11-16')
  then raise notice 'PASS: a coach sets a plan''s start and moves everyone on it';
  else raise notice 'FAIL: a coach could not set a plan''s start';
  end if;
end $$;

select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000002', false);
update training_plans set starts_on = '2027-01-04' where id = 'd4000000-0000-0000-0000-000000000001';
update plan_assignments set starts_on = '2027-01-04' where plan_id = 'd4000000-0000-0000-0000-000000000001';
reset role;
do $$
begin
  if (select starts_on from training_plans where id = 'd4000000-0000-0000-0000-000000000001') = '2026-11-16'
     and not exists (select 1 from plan_assignments
                      where plan_id = 'd4000000-0000-0000-0000-000000000001'
                        and starts_on <> '2026-11-16')
  then raise notice 'PASS: a runner cannot move a plan''s start';
  else raise notice 'FAIL: a runner moved a plan''s start';
  end if;
end $$;

-- Brothers and sisters (0029): one parent code for every runner in a family.
reset role;
insert into auth.users (id) values
  ('b5000000-0000-0000-0000-000000000001'),  -- the parent
  ('b5000000-0000-0000-0000-000000000002'),  -- Jack, who has a phone
  ('b5000000-0000-0000-0000-000000000003'),  -- second family's parent
  ('b5000000-0000-0000-0000-000000000004');  -- second family's runner
create table sib_codes (runner_name text, athlete_code text, parent_code text);
grant all on sib_codes to authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000001', false);
insert into sib_codes select * from create_family_codes_for(array['Jack Sib', ' ', 'Emmy Sib'], '2026', 'private_client');
do $$
begin
  if (select count(*) from sib_codes) = 2
     and (select count(distinct parent_code) from sib_codes) = 1
     and (select count(distinct athlete_code) from sib_codes) = 2
     and (select role from invite_codes where code = (select athlete_code from sib_codes where runner_name = 'Emmy Sib')) = 'private_client'
  then raise notice 'PASS: a coach issues one parent code for two runners';
  else raise notice 'FAIL: sibling codes were wrong';
  end if;
end $$;

-- The parent signs in with the one code and sees both runners waiting.
select set_config('request.jwt.claim.sub', 'b5000000-0000-0000-0000-000000000001', false);
select redeem_invite_code((select parent_code from sib_codes limit 1));
do $$
begin
  if (select count(distinct invite_id) from my_runners_to_set_up()) = 2
  then raise notice 'PASS: one parent code shows both runners to set up';
  else raise notice 'FAIL: the parent did not see both runners';
  end if;
end $$;

do $$
begin
  perform create_family_codes_for(array['Sneaky'], '2026');
  raise notice 'FAIL: a parent issued codes';
exception when others then
  raise notice 'PASS: only coaches issue family codes (%)', sqlerrm;
end $$;

-- Emmy has no phone and is set up by name. That must spend Emmy's code, not
-- Jack's, though Jack's is older.
select set_config('test.emmy',
  set_up_runner((select family_id from my_runners_to_set_up() limit 1), 'Emmy Sib')::text, false);
-- Parents cannot read invite_codes, so the check runs as the owner.
reset role;
do $$
begin
  if (select redeemed_by from invite_codes
       where code = (select athlete_code from sib_codes where runner_name = 'Emmy Sib'))
       = current_setting('test.emmy')::uuid
     and (select redeemed_at from invite_codes
           where code = (select athlete_code from sib_codes where runner_name = 'Jack Sib')) is null
  then raise notice 'PASS: setting up one sibling spends that sibling''s code';
  else raise notice 'FAIL: setting up Emmy spent the wrong code';
  end if;
end $$;
set role authenticated;

-- Jack signs in on his own phone with his own code, and the parent sees both.
select set_config('request.jwt.claim.sub', 'b5000000-0000-0000-0000-000000000002', false);
select redeem_invite_code((select athlete_code from sib_codes where runner_name = 'Jack Sib'));
select set_config('request.jwt.claim.sub', 'b5000000-0000-0000-0000-000000000001', false);
do $$
begin
  if (select count(*) from guardian_links where guardian_id = auth.uid()) = 2
     and can_view_athlete(auth.uid(), 'b5000000-0000-0000-0000-000000000002')
  then raise notice 'PASS: one parent code links a parent to both runners';
  else raise notice 'FAIL: the parent is not linked to both runners';
  end if;
end $$;

-- A third child joins the family later under the same parent code.
select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000001', false);
do $$
declare v_code text;
begin
  v_code := add_runner_to_family(lower((select parent_code from sib_codes limit 1)), 'Third Sib', '2026');
  if (select family_id from invite_codes where code = v_code)
       = (select family_id from invite_codes where code = (select parent_code from sib_codes limit 1))
  then raise notice 'PASS: a coach adds a runner to a family by its parent code';
  else raise notice 'FAIL: the added runner is in the wrong family';
  end if;
end $$;

do $$
begin
  perform add_runner_to_family('NOSUCHCODE', 'Nobody', '2026');
  raise notice 'FAIL: a runner was added to a family that does not exist';
exception when others then
  raise notice 'PASS: adding to an unknown family is refused (%)', sqlerrm;
end $$;

select set_config('request.jwt.claim.sub', 'b5000000-0000-0000-0000-000000000001', false);
do $$
declare v_kid uuid;
begin
  v_kid := set_up_runner((select family_id from my_runners_to_set_up()), 'Tre',
                         (select invite_id from my_runners_to_set_up()));
  if (select count(*) from guardian_links where guardian_id = auth.uid()) = 3
  then raise notice 'PASS: the added runner is set up under the same parent';
  else raise notice 'FAIL: the added runner was not linked';
  end if;
end $$;

-- Removing one runner leaves the parent, who still has the others.
select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000001', false);
do $$
begin
  perform remove_from_clinic('b5000000-0000-0000-0000-000000000002');
  if exists (select 1 from profiles where id = 'b5000000-0000-0000-0000-000000000001')
  then raise notice 'PASS: removing one sibling keeps their parent';
  else raise notice 'FAIL: removing one sibling removed the parent';
  end if;
end $$;

-- A parent whose other child has not signed in yet is not removed with the
-- first, and that child's code still works.
reset role;
truncate sib_codes;
set role authenticated;
select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000001', false);
insert into sib_codes select * from create_family_codes_for(array['Solo A', 'Solo B'], '2026');
select set_config('request.jwt.claim.sub', 'b5000000-0000-0000-0000-000000000003', false);
select redeem_invite_code((select parent_code from sib_codes limit 1));
select set_config('request.jwt.claim.sub', 'b5000000-0000-0000-0000-000000000004', false);
select redeem_invite_code((select athlete_code from sib_codes where runner_name = 'Solo A'));
select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000001', false);
do $$
begin
  perform remove_from_clinic('b5000000-0000-0000-0000-000000000004');
  if exists (select 1 from profiles where id = 'b5000000-0000-0000-0000-000000000003')
     and exists (select 1 from invite_codes
                  where code = (select athlete_code from sib_codes where runner_name = 'Solo B'))
  then raise notice 'PASS: a sibling still to sign in keeps the parent and their code';
  else raise notice 'FAIL: removing one runner took the waiting sibling''s family with it';
  end if;
end $$;
reset role;

-- Parents see their runner's training (0030): the plan and its workouts, for
-- their own runner only.
reset role;
insert into auth.users (id) values
  ('b6000000-0000-0000-0000-000000000001'),  -- parent
  ('b6000000-0000-0000-0000-000000000002'),  -- their runner, no phone
  ('b6000000-0000-0000-0000-000000000003');  -- another family's parent
insert into profiles (id, full_name, role, managed) values
  ('b6000000-0000-0000-0000-000000000001', 'Pat Parent', 'parent', false),
  ('b6000000-0000-0000-0000-000000000002', 'Kit Runner', 'private_client', true),
  ('b6000000-0000-0000-0000-000000000003', 'Other Parent', 'parent', false);
insert into guardian_links (athlete_id, guardian_id)
values ('b6000000-0000-0000-0000-000000000002', 'b6000000-0000-0000-0000-000000000001');
insert into training_plans (id, name, audience, created_by)
values ('b6100000-0000-0000-0000-000000000001', 'Kit''s plan', 'private', 'd3000000-0000-0000-0000-000000000001');
insert into workouts (plan_id, week_number, day_of_week, title)
values ('b6100000-0000-0000-0000-000000000001', 1, 1, 'Easy 2 miles');
insert into plan_assignments (plan_id, athlete_id, starts_on, assigned_by)
values ('b6100000-0000-0000-0000-000000000001', 'b6000000-0000-0000-0000-000000000002',
        '2026-11-16', 'd3000000-0000-0000-0000-000000000001');

set role authenticated;
select set_config('request.jwt.claim.sub', 'b6000000-0000-0000-0000-000000000001', false);
do $$
begin
  if exists (select 1 from training_plans where id = 'b6100000-0000-0000-0000-000000000001')
     and exists (select 1 from workouts where plan_id = 'b6100000-0000-0000-0000-000000000001')
  then raise notice 'PASS: a parent sees their runner''s plan and workouts';
  else raise notice 'FAIL: a parent cannot see their runner''s training';
  end if;
end $$;

select set_config('request.jwt.claim.sub', 'b6000000-0000-0000-0000-000000000003', false);
do $$
begin
  if not exists (select 1 from training_plans where id = 'b6100000-0000-0000-0000-000000000001')
     and not exists (select 1 from workouts where plan_id = 'b6100000-0000-0000-0000-000000000001')
  then raise notice 'PASS: another family''s parent sees none of that training';
  else raise notice 'FAIL: a parent saw another family''s training';
  end if;
end $$;

do $$
begin
  update training_plans set name = 'Mine now' where id = 'b6100000-0000-0000-0000-000000000001';
  insert into workouts (plan_id, week_number, day_of_week, title)
  values ('b6100000-0000-0000-0000-000000000001', 1, 2, 'Sneaky');
  raise notice 'FAIL: a parent wrote to a training plan';
exception when others then
  raise notice 'PASS: parents cannot change training (%)', sqlerrm;
end $$;
reset role;

-- Staff set up a waiting runner (0031): only once their parent has signed in,
-- only staff, and the parent then sees them.
reset role;
insert into auth.users (id) values
  ('b7000000-0000-0000-0000-000000000001'),  -- parent who signed in and stopped
  ('b7000000-0000-0000-0000-000000000002');  -- someone else
truncate sib_codes;
set role authenticated;
select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000001', false);
insert into sib_codes select * from create_family_codes_for(array['Wait One', 'Wait Two'], '2026', 'private_client');
insert into sib_codes select n, a, p from create_family_codes_for(array['No Parent Yet'], '2026') as t(n, a, p);
select set_config('request.jwt.claim.sub', 'b7000000-0000-0000-0000-000000000001', false);
select redeem_invite_code((select parent_code from sib_codes where runner_name = 'Wait One'));

select set_config('request.jwt.claim.sub', 'b7000000-0000-0000-0000-000000000002', false);
do $$
begin
  if (select count(*) from runners_waiting_for_set_up()) = 0
  then raise notice 'PASS: only staff see runners waiting to be set up';
  else raise notice 'FAIL: a non-coach saw runners waiting to be set up';
  end if;
  perform staff_set_up_runner((select invite_id from runners_waiting_for_set_up() limit 1));
  raise notice 'FAIL: a non-coach set up a runner';
exception when others then
  raise notice 'PASS: only staff set up a runner (%)', sqlerrm;
end $$;

select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000001', false);
do $$
declare v_kid uuid; v_invite uuid;
begin
  if (select count(*) from runners_waiting_for_set_up()
       where runner_name in ('Wait One', 'Wait Two')) = 2
     and not exists (select 1 from runners_waiting_for_set_up() where runner_name = 'No Parent Yet')
  then raise notice 'PASS: a coach sees both runners whose parent signed in, and not the others';
  else raise notice 'FAIL: the waiting list was wrong';
  end if;

  select invite_id into v_invite from runners_waiting_for_set_up() where runner_name = 'Wait One';
  v_kid := staff_set_up_runner(v_invite);
  if (select role from profiles where id = v_kid) = 'private_client'
     and (select managed from profiles where id = v_kid)
     and (select full_name from profiles where id = v_kid) = 'Wait One'
     and can_view_athlete('b7000000-0000-0000-0000-000000000001', v_kid)
     and not exists (select 1 from runners_waiting_for_set_up() where runner_name = 'Wait One')
  then raise notice 'PASS: a coach sets up a waiting runner under their parent';
  else raise notice 'FAIL: the runner was not set up right';
  end if;

  begin
    perform staff_set_up_runner(v_invite);
    raise notice 'FAIL: a runner was set up twice';
  exception when others then
    raise notice 'PASS: a runner is set up only once (%)', sqlerrm;
  end;
end $$;

do $$
begin
  perform staff_set_up_runner((select id from invite_codes where full_name = 'No Parent Yet'));
  raise notice 'FAIL: a runner was set up with no parent signed in';
exception when others then
  raise notice 'PASS: a runner needs a parent signed in first (%)', sqlerrm;
end $$;
reset role;

-- Roster order (0032): each coach keeps their own; nobody else reads or writes it.
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000001', false);
insert into roster_order (coach_id, athlete_id, position)
values ('d3000000-0000-0000-0000-000000000001', 'd3000000-0000-0000-0000-000000000002', 0);
do $$
begin
  if (select count(*) from roster_order) = 1
  then raise notice 'PASS: a coach saves their own roster order';
  else raise notice 'FAIL: a coach could not save their roster order';
  end if;
end $$;

select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000002', false);
do $$
begin
  if (select count(*) from roster_order) = 0
  then raise notice 'PASS: a runner cannot see a coach''s roster order';
  else raise notice 'FAIL: a runner saw a coach''s roster order';
  end if;
  insert into roster_order (coach_id, athlete_id, position)
  values ('d3000000-0000-0000-0000-000000000002', 'd3000000-0000-0000-0000-000000000002', 0);
  raise notice 'FAIL: a runner saved a roster order';
exception when others then
  raise notice 'PASS: only coaches keep a roster order (%)', sqlerrm;
end $$;

do $$
begin
  insert into roster_order (coach_id, athlete_id, position)
  values ('d3000000-0000-0000-0000-000000000001', 'd3000000-0000-0000-0000-000000000002', 1);
  raise notice 'FAIL: someone wrote into a coach''s roster order';
exception when others then
  raise notice 'PASS: nobody writes into another''s roster order (%)', sqlerrm;
end $$;
reset role;

-- Rest days (0033): a workout can be a rest day, and a rest day has no splits.
reset role;
do $$
begin
  insert into workouts (plan_id, week_number, day_of_week, title, rest)
  values ('b6100000-0000-0000-0000-000000000001', 1, 7, 'Rest day', true);
  if (select rest from workouts where plan_id = 'b6100000-0000-0000-0000-000000000001' and day_of_week = 7)
  then raise notice 'PASS: a coach can write a rest day';
  else raise notice 'FAIL: the rest day was not saved';
  end if;
end $$;

do $$
begin
  update workouts set split_count = 4
   where plan_id = 'b6100000-0000-0000-0000-000000000001' and day_of_week = 7;
  raise notice 'FAIL: a rest day was given splits';
exception when others then
  raise notice 'PASS: a rest day has no splits (%)', sqlerrm;
end $$;

-- Calls the coach set up (0034): already booked for one runner, seen by that
-- runner's side only, and not cancelled from a family's app.
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000001', false);
do $$
begin
  insert into meeting_slots (id, starts_at, mode, notes, created_by,
                             booked_for, booked_by, booked_at, set_by_coach)
  values ('d5000000-0000-0000-0000-000000000001', now() + interval '2 days', 'phone', 'Race plan',
          'd3000000-0000-0000-0000-000000000001', 'd3000000-0000-0000-0000-000000000002',
          'd3000000-0000-0000-0000-000000000001', now(), true);
  raise notice 'PASS: a coach enters a call they set up';
exception when others then
  raise notice 'FAIL: a coach could not enter a call they set up (%)', sqlerrm;
end $$;

do $$
begin
  insert into meeting_slots (starts_at, created_by, set_by_coach)
  values (now() + interval '2 days', 'd3000000-0000-0000-0000-000000000001', true);
  raise notice 'FAIL: a call was set up for nobody';
exception when others then
  raise notice 'PASS: a call the coach sets up has to be for a runner (%)', sqlerrm;
end $$;

select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000002', false);
do $$
begin
  if exists (select 1 from meeting_slots where id = 'd5000000-0000-0000-0000-000000000001' and set_by_coach)
  then raise notice 'PASS: the runner sees the call the coach set up';
  else raise notice 'FAIL: the runner cannot see the call the coach set up';
  end if;
end $$;

select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000005', false);
do $$
begin
  if not exists (select 1 from meeting_slots where id = 'd5000000-0000-0000-0000-000000000001')
  then raise notice 'PASS: another runner does not see the call';
  else raise notice 'FAIL: another runner saw someone else''s call';
  end if;
end $$;

select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000003', false);
do $$
begin
  if exists (select 1 from meeting_slots where id = 'd5000000-0000-0000-0000-000000000001')
  then raise notice 'PASS: the runner''s parent sees the call';
  else raise notice 'FAIL: the runner''s parent cannot see the call';
  end if;
end $$;

do $$
begin
  perform cancel_meeting_booking('d5000000-0000-0000-0000-000000000001');
  raise notice 'FAIL: a family cancelled a call the coach set up';
exception when others then
  raise notice 'PASS: a family cannot cancel a call the coach set up (%)', sqlerrm;
end $$;

reset role;
do $$
begin
  if exists (select 1 from meeting_slots
              where id = 'd5000000-0000-0000-0000-000000000001'
                and booked_for = 'd3000000-0000-0000-0000-000000000002' and set_by_coach)
  then raise notice 'PASS: the call stays booked for the runner';
  else raise notice 'FAIL: the call came loose from the runner';
  end if;
end $$;

-- Entering a call does not swallow the announcement for open times added
-- just after it.
insert into meeting_slots (id, starts_at, created_by, created_at,
                           booked_for, booked_by, booked_at, set_by_coach)
values ('d5000000-0000-0000-0000-000000000002', now() + interval '6 days',
        'd1000000-0000-0000-0000-000000000001', now() + interval '5 days',
        'd3000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000001', now(), true);
insert into meeting_slots (id, starts_at, created_by, created_at)
values ('d5000000-0000-0000-0000-000000000003', now() + interval '6 days',
        'd1000000-0000-0000-0000-000000000001', now() + interval '5 days 5 minutes');
do $$
begin
  if not exists (select 1 from meeting_slot_recipients('d5000000-0000-0000-0000-000000000002'))
  then raise notice 'PASS: entering a call the coach set up notifies no one';
  else raise notice 'FAIL: a call the coach set up went out to families';
  end if;
  if exists (select 1 from meeting_slot_recipients('d5000000-0000-0000-0000-000000000003'))
  then raise notice 'PASS: open times added right after a call are still announced';
  else raise notice 'FAIL: an entered call silenced the open times after it';
  end if;
end $$;

-- Checking meetings off (0035): only staff tick a meeting off, and a ticked-off
-- open time cannot be booked.
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000001', false);
insert into meeting_slots (id, starts_at, created_by)
values ('d6000000-0000-0000-0000-000000000001', now() + interval '3 days',
        'd3000000-0000-0000-0000-000000000001');
do $$
declare n int;
begin
  update meeting_slots set done_at = now() where id = 'd6000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  if n = 1 then raise notice 'PASS: a coach checks a meeting off';
  else raise notice 'FAIL: a coach could not check a meeting off';
  end if;
end $$;

select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000003', false);
do $$
begin
  perform book_meeting_slot('d6000000-0000-0000-0000-000000000001',
                            'd3000000-0000-0000-0000-000000000002');
  raise notice 'FAIL: a family booked a time the coach checked off';
exception when others then
  raise notice 'PASS: a checked-off time cannot be booked (%)', sqlerrm;
end $$;

-- The call the coach set up for this family (0034): they cannot tick it off,
-- or un-tick anything, themselves.
update meeting_slots set done_at = now() where id = 'd5000000-0000-0000-0000-000000000001';
update meeting_slots set done_at = null where id = 'd6000000-0000-0000-0000-000000000001';
reset role;
do $$
begin
  if (select done_at is null from meeting_slots where id = 'd5000000-0000-0000-0000-000000000001')
     and (select done_at is not null from meeting_slots where id = 'd6000000-0000-0000-0000-000000000001')
  then raise notice 'PASS: only staff check meetings off or back on';
  else raise notice 'FAIL: a family changed whether a meeting is checked off';
  end if;
end $$;

-- Races (0036): a race day on a plan, with its meet and events, and a time
-- logged for each event.
reset role;
do $$
begin
  insert into workouts (plan_id, week_number, day_of_week, title, race, meet, race_events)
  values ('b6100000-0000-0000-0000-000000000001', 1, 6, 'Indoor Opener', true, 'Indoor Opener',
          '[{"event": "1600m", "heat": "2", "hip": "7"}, {"event": "800m", "heat": null, "hip": "7"}]');
  raise notice 'PASS: a coach puts a race with its events on a plan';
exception when others then
  raise notice 'FAIL: a race could not be put on a plan (%)', sqlerrm;
end $$;

do $$
declare refused int := 0;
begin
  begin
    insert into workouts (plan_id, week_number, day_of_week, title, race, rest, meet, race_events)
    values ('b6100000-0000-0000-0000-000000000001', 2, 1, 'x', true, true, 'Meet', '[{"event": "1600m"}]');
  exception when check_violation then refused := refused + 1;
  end;
  begin
    insert into workouts (plan_id, week_number, day_of_week, title, race, race_events)
    values ('b6100000-0000-0000-0000-000000000001', 2, 2, 'x', true, '[{"event": "1600m"}]');
  exception when check_violation then refused := refused + 1;
  end;
  begin
    insert into workouts (plan_id, week_number, day_of_week, title, race, meet, race_events)
    values ('b6100000-0000-0000-0000-000000000001', 2, 3, 'x', true, 'Meet', '[]');
  exception when check_violation then refused := refused + 1;
  end;
  begin
    insert into workouts (plan_id, week_number, day_of_week, title, race, meet, race_events)
    values ('b6100000-0000-0000-0000-000000000001', 2, 4, 'x', true, 'Meet', '[{"heat": "2"}]');
  exception when check_violation then refused := refused + 1;
  end;
  begin
    insert into workouts (plan_id, week_number, day_of_week, title, race_events)
    values ('b6100000-0000-0000-0000-000000000001', 2, 5, 'x', '[{"event": "1600m"}]');
  exception when check_violation then refused := refused + 1;
  end;
  if refused = 5
  then raise notice 'PASS: a race is never a rest day, needs its meet and a named event, and events belong only on races';
  else raise notice 'FAIL: % of 5 bad races were refused', refused;
  end if;
end $$;

-- The parent enters Kit's results: a time for the 1600m, the 800m not run.
set role authenticated;
select set_config('request.jwt.claim.sub', 'b6000000-0000-0000-0000-000000000001', false);
do $$
begin
  insert into workout_logs (athlete_id, workout_id, logged_on, race_seconds, notes)
  select 'b6000000-0000-0000-0000-000000000002', id, '2026-11-21', '{298.32, null}', 'Went out in 72.'
    from workouts
   where plan_id = 'b6100000-0000-0000-0000-000000000001' and race;
  if (select race_seconds[1] from workout_logs
       where athlete_id = 'b6000000-0000-0000-0000-000000000002' and race_seconds is not null) = 298.32
  then raise notice 'PASS: race results keep each event''s time to the hundredth';
  else raise notice 'FAIL: the race time was not kept';
  end if;
exception when others then
  raise notice 'FAIL: a parent could not log race results (%)', sqlerrm;
end $$;

do $$
declare refused int := 0;
begin
  begin
    insert into workout_logs (athlete_id, logged_on, race_seconds)
    values ('b6000000-0000-0000-0000-000000000002', '2026-11-21', '{null, null}');
  exception when check_violation then refused := refused + 1;
  end;
  begin
    insert into workout_logs (athlete_id, logged_on, race_seconds)
    values ('b6000000-0000-0000-0000-000000000002', '2026-11-21', '{-5}');
  exception when check_violation then refused := refused + 1;
  end;
  if refused = 2
  then raise notice 'PASS: race results need at least one real time';
  else raise notice 'FAIL: % of 2 bad race results were refused', refused;
  end if;
end $$;
reset role;

-- 0037: best times to the hundredth, and the race and coach-call alerts.
do $$
begin
  insert into personal_bests (athlete_id, event, result_seconds)
  values ('d3000000-0000-0000-0000-000000000002', '1600m', 298.32),
         ('d3000000-0000-0000-0000-000000000002', '5K', 1188);
  if (select result_seconds from personal_bests
       where athlete_id = 'd3000000-0000-0000-0000-000000000002' and event = '1600m') = 298.32
     and (select result_seconds from personal_bests
       where athlete_id = 'd3000000-0000-0000-0000-000000000002' and event = '5K') = 1188
  then raise notice 'PASS: a best time keeps hundredths when given, and whole seconds when not';
  else raise notice 'FAIL: best times lost their hundredths';
  end if;
end $$;

do $$
declare names text;
begin
  -- The plan was just edited, so an ordinary workout change stays quiet; a
  -- race added now is still news.
  update plan_notices set sent_at = now()
   where plan_id = 'd4000000-0000-0000-0000-000000000001';
  select string_agg(p.full_name, ', ' order by p.full_name) into names
    from race_recipients('d4000000-0000-0000-0000-000000000001') r
    join profiles p on p.id = r.profile_id;
  if names = 'Plan Parent, Plan Runner'
  then raise notice 'PASS: a race added to a plan tells its runners and parents, even right after other edits';
  else raise notice 'FAIL: race recipients were %', names;
  end if;

  if not exists (select 1 from workout_recipients('d4000000-0000-0000-0000-000000000001'))
  then raise notice 'PASS: edits right after a race alert stay quiet';
  else raise notice 'FAIL: an edit right after the race alert sent another';
  end if;
end $$;

insert into auth.users (id) values
  ('d6000000-0000-0000-0000-000000000001'), ('d6000000-0000-0000-0000-000000000002'),
  ('d6000000-0000-0000-0000-000000000003');
insert into profiles (id, full_name, role, push_token, notification_prefs) values
  ('d6000000-0000-0000-0000-000000000001', 'Call Runner',  'private_client', 'ExponentPushToken[callrun]', '{"meetings": true}'),
  ('d6000000-0000-0000-0000-000000000002', 'Call Parent',  'parent',         'ExponentPushToken[callpar]', '{"meetings": true}'),
  ('d6000000-0000-0000-0000-000000000003', 'Other Family', 'parent',         'ExponentPushToken[calloth]', '{"meetings": true}');
insert into guardian_links (athlete_id, guardian_id)
values ('d6000000-0000-0000-0000-000000000001', 'd6000000-0000-0000-0000-000000000002');
insert into meeting_slots (id, starts_at, mode, created_by, booked_for, booked_by, booked_at, set_by_coach) values
  ('d6100000-0000-0000-0000-000000000001', now() + interval '1 day', 'phone',
   'd3000000-0000-0000-0000-000000000001', 'd6000000-0000-0000-0000-000000000001',
   'd3000000-0000-0000-0000-000000000001', now(), true),
  ('d6100000-0000-0000-0000-000000000002', now() - interval '1 day', 'phone',
   'd3000000-0000-0000-0000-000000000001', 'd6000000-0000-0000-0000-000000000001',
   'd3000000-0000-0000-0000-000000000001', now(), true);
insert into meeting_slots (id, starts_at, created_by)
values ('d6100000-0000-0000-0000-000000000003', now() + interval '2 days', 'd3000000-0000-0000-0000-000000000001');

do $$
declare names text;
begin
  select string_agg(p.full_name, ', ' order by p.full_name) into names
    from coach_call_recipients('d6100000-0000-0000-0000-000000000001') r
    join profiles p on p.id = r.profile_id;
  if names = 'Call Parent, Call Runner'
  then raise notice 'PASS: a call the coach sets up tells that runner and their parent, nobody else';
  else raise notice 'FAIL: coach call recipients were %', names;
  end if;

  if not exists (select 1 from coach_call_recipients('d6100000-0000-0000-0000-000000000002'))
     and not exists (select 1 from coach_call_recipients('d6100000-0000-0000-0000-000000000003'))
  then raise notice 'PASS: a past call, or an open time, sends no coach-call alert';
  else raise notice 'FAIL: a past call or open time sent a coach-call alert';
  end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', 'd6000000-0000-0000-0000-000000000001', false);
do $$
declare refused int := 0;
begin
  begin
    perform coach_call_recipients('d6100000-0000-0000-0000-000000000001');
  exception when insufficient_privilege then refused := refused + 1;
  end;
  begin
    perform race_recipients('d4000000-0000-0000-0000-000000000001');
  exception when insufficient_privilege then refused := refused + 1;
  end;
  if refused = 2
  then raise notice 'PASS: a signed-in user cannot list race or call push tokens';
  else raise notice 'FAIL: % of 2 push-token lists were refused', refused;
  end if;
end $$;
reset role;

-- 0038: links and PDFs shared with a meeting.
set role authenticated;
select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000001', false);
do $$
begin
  insert into storage.objects (bucket_id, name)
  values ('meeting-files', 'd5000000-0000-0000-0000-000000000001/race-plan.pdf');
  insert into meeting_attachments (slot_id, title, url, created_by) values
    ('d5000000-0000-0000-0000-000000000001', 'Meet info', 'https://example.com/meet',
     'd3000000-0000-0000-0000-000000000001');
  insert into meeting_attachments (slot_id, title, storage_path, created_by) values
    ('d5000000-0000-0000-0000-000000000001', 'Race plan',
     'd5000000-0000-0000-0000-000000000001/race-plan.pdf', 'd3000000-0000-0000-0000-000000000001');
  insert into meeting_attachments (slot_id, title, url, created_by) values
    ('d6100000-0000-0000-0000-000000000003', 'What to bring', 'https://example.com/bring',
     'd3000000-0000-0000-0000-000000000001');
  raise notice 'PASS: a coach shares links and a PDF with meetings';
exception when others then
  raise notice 'FAIL: a coach could not share with a meeting (%)', sqlerrm;
end $$;

do $$
declare refused int := 0;
begin
  begin
    insert into meeting_attachments (slot_id, title)
    values ('d5000000-0000-0000-0000-000000000001', 'Nothing');
  exception when check_violation then refused := refused + 1;
  end;
  begin
    insert into meeting_attachments (slot_id, title, url, storage_path)
    values ('d5000000-0000-0000-0000-000000000001', 'Both', 'https://example.com', 'x.pdf');
  exception when check_violation then refused := refused + 1;
  end;
  begin
    insert into meeting_attachments (slot_id, title, url)
    values ('d5000000-0000-0000-0000-000000000001', 'Script', 'javascript:alert(1)');
  exception when check_violation then refused := refused + 1;
  end;
  if refused = 3
  then raise notice 'PASS: a shared item is one web link or one file, never neither, both, or a script';
  else raise notice 'FAIL: % of 3 bad shared items were refused', refused;
  end if;
end $$;

-- The runner and their parent see the call's link and PDF; so can they open the file.
select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000002', false);
do $$
declare n int; f int;
begin
  select count(*) into n from meeting_attachments where slot_id = 'd5000000-0000-0000-0000-000000000001';
  select count(*) into f from storage.objects
   where bucket_id = 'meeting-files' and name = 'd5000000-0000-0000-0000-000000000001/race-plan.pdf';
  if n = 2 and f = 1
  then raise notice 'PASS: the runner sees what the coach shared with their call, PDF included';
  else raise notice 'FAIL: the runner saw % items and % files', n, f;
  end if;
end $$;

select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000003', false);
do $$
declare n int;
begin
  select count(*) into n from meeting_attachments where slot_id = 'd5000000-0000-0000-0000-000000000001';
  if n = 2
  then raise notice 'PASS: the runner''s parent sees what was shared with the call';
  else raise notice 'FAIL: the parent saw % shared items', n;
  end if;
end $$;

-- Another family sees nothing of that call, but does see an open time's link.
select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000005', false);
do $$
declare n int; f int; o int;
begin
  select count(*) into n from meeting_attachments where slot_id = 'd5000000-0000-0000-0000-000000000001';
  select count(*) into f from storage.objects where bucket_id = 'meeting-files';
  select count(*) into o from meeting_attachments where slot_id = 'd6100000-0000-0000-0000-000000000003';
  if n = 0 and f = 0 and o = 1
  then raise notice 'PASS: another family sees nothing shared with someone else''s call, and sees an open time''s link';
  else raise notice 'FAIL: another family saw % items and % files of the call, % of the open time', n, f, o;
  end if;
end $$;

-- A family cannot share anything themselves.
select set_config('request.jwt.claim.sub', 'd3000000-0000-0000-0000-000000000002', false);
do $$
declare refused int := 0;
begin
  begin
    insert into meeting_attachments (slot_id, title, url)
    values ('d5000000-0000-0000-0000-000000000001', 'Mine', 'https://example.com/mine');
  exception when insufficient_privilege then refused := refused + 1;
  end;
  begin
    insert into storage.objects (bucket_id, name)
    values ('meeting-files', 'd5000000-0000-0000-0000-000000000001/mine.pdf');
  exception when insufficient_privilege then refused := refused + 1;
  end;
  if refused = 2
  then raise notice 'PASS: a family cannot add links or upload files to a meeting';
  else raise notice 'FAIL: % of 2 family uploads were refused', refused;
  end if;
end $$;
reset role;

do $$
begin
  delete from meeting_slots where id = 'd6100000-0000-0000-0000-000000000003';
  if not exists (select 1 from meeting_attachments where slot_id = 'd6100000-0000-0000-0000-000000000003')
  then raise notice 'PASS: deleting a meeting takes what was shared with it too';
  else raise notice 'FAIL: shared items outlived their meeting';
  end if;
end $$;

-- 0039: warm-up and cool-down on a logged run, by the runner or their parent.
set role authenticated;
select set_config('request.jwt.claim.sub', 'b6000000-0000-0000-0000-000000000001', false);
do $$
begin
  insert into workout_logs (athlete_id, logged_on, distance_miles, duration_seconds,
                            warmup_miles, warmup_seconds, cooldown_miles, cooldown_seconds)
  values ('b6000000-0000-0000-0000-000000000002', '2026-12-08', 3, 1110, 2, 1020, 1.5, 780);
  if (select warmup_miles + cooldown_miles + distance_miles from workout_logs
       where athlete_id = 'b6000000-0000-0000-0000-000000000002' and logged_on = '2026-12-08') = 6.5
  then raise notice 'PASS: a parent logs a workout with its warm-up and cool-down';
  else raise notice 'FAIL: the warm-up and cool-down were not kept';
  end if;
exception when others then
  raise notice 'FAIL: a warm-up and cool-down could not be logged (%)', sqlerrm;
end $$;

do $$
declare refused int := 0;
begin
  begin
    insert into workout_logs (athlete_id, logged_on, warmup_miles)
    values ('b6000000-0000-0000-0000-000000000002', '2026-12-08', 0);
  exception when check_violation then refused := refused + 1;
  end;
  begin
    insert into workout_logs (athlete_id, logged_on, cooldown_seconds)
    values ('b6000000-0000-0000-0000-000000000002', '2026-12-08', -60);
  exception when check_violation then refused := refused + 1;
  end;
  if refused = 2
  then raise notice 'PASS: warm-up and cool-down miles and times must be real';
  else raise notice 'FAIL: % of 2 bad warm-up or cool-down entries were refused', refused;
  end if;
end $$;
reset role;

-- 0040: a coach likes a run; the runner and their parent see who did.
insert into auth.users (id) values
  ('c9000000-0000-0000-0000-000000000001'),
  ('c9000000-0000-0000-0000-000000000002'),
  ('c9000000-0000-0000-0000-000000000003'),
  ('c9000000-0000-0000-0000-000000000004');
insert into profiles (id, full_name, role) values
  ('c9000000-0000-0000-0000-000000000001', 'Liked Runner', 'athlete'),
  ('c9000000-0000-0000-0000-000000000002', 'Liked Parent', 'parent'),
  ('c9000000-0000-0000-0000-000000000003', 'Other Runner', 'athlete'),
  ('c9000000-0000-0000-0000-000000000004', 'Second Coach', 'coach');
insert into guardian_links (athlete_id, guardian_id)
values ('c9000000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000002');
insert into workout_logs (id, athlete_id, logged_on, distance_miles, duration_seconds)
values ('c9000000-0000-0000-0000-0000000000aa', 'c9000000-0000-0000-0000-000000000001', '2026-12-20', 5, 2400);

set role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-1111-1111-1111-111111111111', false);
do $$
begin
  insert into run_likes (log_id, coach_id, coach_name)
  values ('c9000000-0000-0000-0000-0000000000aa', 'aaaaaaaa-1111-1111-1111-111111111111', 'Someone Else');
  if (select coach_name from run_likes
       where log_id = 'c9000000-0000-0000-0000-0000000000aa'
         and coach_id = 'aaaaaaaa-1111-1111-1111-111111111111') = 'Bela Doss'
  then raise notice 'PASS: a coach likes a run, under their own name whatever the app sends';
  else raise notice 'FAIL: the like did not carry the coach''s own name';
  end if;
exception when others then
  raise notice 'FAIL: a coach could not like a run (%)', sqlerrm;
end $$;

do $$
begin
  insert into run_likes (log_id, coach_id)
  values ('c9000000-0000-0000-0000-0000000000aa', 'c9000000-0000-0000-0000-000000000004');
  raise notice 'FAIL: a coach liked a run in another coach''s name';
exception when others then
  raise notice 'PASS: a coach likes only as themselves (%)', sqlerrm;
end $$;

-- The runner and their parent see it; another runner does not.
select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000001', false);
do $$
begin
  if (select count(*) from run_likes where log_id = 'c9000000-0000-0000-0000-0000000000aa') = 1
  then raise notice 'PASS: the runner sees the coach''s like on their run';
  else raise notice 'FAIL: the runner cannot see the like';
  end if;
end $$;

do $$
begin
  insert into run_likes (log_id, coach_id)
  values ('c9000000-0000-0000-0000-0000000000aa', 'c9000000-0000-0000-0000-000000000001');
  raise notice 'FAIL: a runner liked their own run';
exception when others then
  raise notice 'PASS: only staff can like a run (%)', sqlerrm;
end $$;

select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000002', false);
do $$
begin
  if (select count(*) from run_likes where log_id = 'c9000000-0000-0000-0000-0000000000aa') = 1
  then raise notice 'PASS: the runner''s parent sees the like';
  else raise notice 'FAIL: the parent cannot see the like';
  end if;
end $$;

select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000003', false);
do $$
begin
  if (select count(*) from run_likes) = 0
  then raise notice 'PASS: another family sees no likes';
  else raise notice 'FAIL: another family can see likes on someone else''s run';
  end if;
end $$;

-- Another coach cannot take Bela's like back; Bela can.
select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000004', false);
delete from run_likes where log_id = 'c9000000-0000-0000-0000-0000000000aa';
select set_config('request.jwt.claim.sub', 'aaaaaaaa-1111-1111-1111-111111111111', false);
do $$
begin
  if (select count(*) from run_likes where log_id = 'c9000000-0000-0000-0000-0000000000aa') = 1
  then raise notice 'PASS: a coach cannot remove another coach''s like';
  else raise notice 'FAIL: another coach removed Bela''s like';
  end if;
  delete from run_likes where log_id = 'c9000000-0000-0000-0000-0000000000aa';
  if (select count(*) from run_likes where log_id = 'c9000000-0000-0000-0000-0000000000aa') = 0
  then raise notice 'PASS: a coach takes back their own like';
  else raise notice 'FAIL: a coach could not take back their like';
  end if;
end $$;
reset role;

-- 0041: who opened a Learn session, counted for the coaches.
insert into posts (id, author_id, title, slug, body, audience, published_at) values
  ('c9100000-0000-0000-0000-000000000001', 'aaaaaaaa-1111-1111-1111-111111111111', 'Pacing', 'views-pacing', 'Body', 'everyone', now()),
  ('c9100000-0000-0000-0000-000000000002', 'aaaaaaaa-1111-1111-1111-111111111111', 'Draft', 'views-draft', 'Body', 'everyone', null);

set role authenticated;
select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000001', false);
do $$
begin
  insert into lesson_views (post_id, profile_id)
  values ('c9100000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001')
  on conflict do nothing;
  insert into lesson_views (post_id, profile_id)
  values ('c9100000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001')
  on conflict do nothing;
  if (select count(*) from lesson_views where post_id = 'c9100000-0000-0000-0000-000000000001') = 1
  then raise notice 'PASS: opening a session records one view however often it is opened';
  else raise notice 'FAIL: views were not counted once per person';
  end if;
exception when others then
  raise notice 'FAIL: a runner could not record a view (%)', sqlerrm;
end $$;

do $$
begin
  insert into lesson_views (post_id, profile_id)
  values ('c9100000-0000-0000-0000-000000000002', 'c9000000-0000-0000-0000-000000000001');
  raise notice 'FAIL: a view was recorded on a session the runner cannot see';
exception when others then
  raise notice 'PASS: no view on a session the runner cannot see (%)', sqlerrm;
end $$;

do $$
begin
  insert into lesson_views (post_id, profile_id)
  values ('c9100000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000003');
  raise notice 'FAIL: a runner recorded a view for someone else';
exception when others then
  raise notice 'PASS: a view is recorded only for yourself (%)', sqlerrm;
end $$;

insert into lesson_completions (post_id, profile_id)
values ('c9100000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001');

do $$
begin
  if (select count(*) from lesson_view_counts()) = 0
  then raise notice 'PASS: a runner cannot read the view counts';
  else raise notice 'FAIL: a runner read the coaches'' view counts';
  end if;
end $$;

select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000002', false);
insert into lesson_views (post_id, profile_id)
values ('c9100000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000002');

select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000003', false);
do $$
begin
  if (select count(*) from lesson_views) = 0
  then raise notice 'PASS: another family cannot see who viewed a session';
  else raise notice 'FAIL: another family can see other people''s views';
  end if;
end $$;

-- A coach opening it is not counted; the coach sees two people, one done.
select set_config('request.jwt.claim.sub', 'aaaaaaaa-1111-1111-1111-111111111111', false);
insert into lesson_views (post_id, profile_id)
values ('c9100000-0000-0000-0000-000000000001', 'aaaaaaaa-1111-1111-1111-111111111111');
do $$
declare r record;
begin
  select * into r from lesson_view_counts() where post_id = 'c9100000-0000-0000-0000-000000000001';
  if r.viewers = 2 and r.runners = 1 and r.parents = 1 and r.done = 1
  then raise notice 'PASS: the coach sees 2 people viewed (1 runner, 1 parent), 1 done, coaches left out';
  else raise notice 'FAIL: view counts were % viewers, % runners, % parents, % done', r.viewers, r.runners, r.parents, r.done;
  end if;
end $$;
reset role;

-- 0042: the evening reminder to log today's workout.
insert into auth.users (id) values ('c9000000-0000-0000-0000-000000000005');
insert into profiles (id, full_name, role, managed) values
  ('c9000000-0000-0000-0000-000000000005', 'Mo Managed', 'athlete', true);
insert into guardian_links (athlete_id, guardian_id)
values ('c9000000-0000-0000-0000-000000000005', 'c9000000-0000-0000-0000-000000000002');
update profiles set push_token = 'ExponentPushToken[runner]' where id = 'c9000000-0000-0000-0000-000000000001';
update profiles set push_token = 'ExponentPushToken[parent]' where id = 'c9000000-0000-0000-0000-000000000002';
insert into training_plans (id, name, created_by)
values ('c9200000-0000-0000-0000-000000000001', 'Reminder plan', 'aaaaaaaa-1111-1111-1111-111111111111');
insert into workouts (plan_id, week_number, day_of_week, title, rest, race, meet) values
  ('c9200000-0000-0000-0000-000000000001', 1, 1, 'Easy run', false, false, null),
  ('c9200000-0000-0000-0000-000000000001', 1, 2, 'Rest day', true, false, null),
  ('c9200000-0000-0000-0000-000000000001', 1, 3, 'Opener', false, true, 'Opener');
insert into plan_assignments (plan_id, athlete_id, starts_on, assigned_by) values
  ('c9200000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001', '2026-12-21', 'aaaaaaaa-1111-1111-1111-111111111111'),
  ('c9200000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000005', '2026-12-21', 'aaaaaaaa-1111-1111-1111-111111111111');

do $$
declare v jsonb;
begin
  if (select count(*) from log_reminder_due('2026-12-21')) = 2
  then raise notice 'PASS: both runners with a workout today and nothing logged are due a reminder';
  else raise notice 'FAIL: % runners due a reminder, expected 2', (select count(*) from log_reminder_due('2026-12-21'));
  end if;

  v := queue_log_reminders('2026-12-21');
  if jsonb_array_length(v) = 2
     and v @> '[{"to": "ExponentPushToken[runner]", "title": "Log today''s workout"}]'
     and exists (select 1 from jsonb_array_elements(v) m
                  where m->>'to' = 'ExponentPushToken[parent]' and m->>'body' like 'Mo had Easy run planned today%')
  then raise notice 'PASS: the runner is reminded, and a runner without a phone through their parent';
  else raise notice 'FAIL: wrong reminders: %', v;
  end if;

  if jsonb_array_length(queue_log_reminders('2026-12-21')) = 0
  then raise notice 'PASS: nobody is reminded twice in a day';
  else raise notice 'FAIL: a runner was reminded twice in one day';
  end if;

  if (select count(*) from log_reminder_due('2026-12-22')) = 0
  then raise notice 'PASS: no reminder on a rest day';
  else raise notice 'FAIL: a rest day sent a reminder';
  end if;

  -- Race day: the runner logs their times; the parent has reminders off.
  insert into workout_logs (athlete_id, logged_on, distance_miles)
  values ('c9000000-0000-0000-0000-000000000001', '2026-12-23', 4);
  if (select array_agg(athlete_id) from log_reminder_due('2026-12-23')) = array['c9000000-0000-0000-0000-000000000005'::uuid]
  then raise notice 'PASS: a runner who logged today is not reminded';
  else raise notice 'FAIL: a runner who logged was still due a reminder';
  end if;
  update profiles set notification_prefs = notification_prefs || '{"reminders": false}'
   where id = 'c9000000-0000-0000-0000-000000000002';
  if jsonb_array_length(queue_log_reminders('2026-12-23')) = 0
  then raise notice 'PASS: switching reminders off in Settings stops them';
  else raise notice 'FAIL: a reminder went to someone who switched them off';
  end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000001', false);
do $$
begin
  perform queue_log_reminders('2026-12-24');
  raise notice 'FAIL: the app could run the reminder queue';
exception when insufficient_privilege then
  raise notice 'PASS: only the database timer can send reminders';
end $$;
reset role;

-- The notify Edge Function lets a caller through only if push_recipients()
-- answers them (callerIsDatabase): the app's public key and a signed-in
-- person must both be refused, and the question it asks must list nobody.
do $$
begin
  if not exists (select 1 from push_recipients('coaches', 'caller_check', null))
  then raise notice 'PASS: the alert caller check lists nobody';
  else raise notice 'FAIL: the alert caller check listed push tokens';
  end if;
end $$;

set role anon;
do $$
begin
  perform push_recipients('coaches', 'caller_check', null);
  raise notice 'FAIL: the app''s public key passed the alert caller check';
exception when insufficient_privilege then
  raise notice 'PASS: the app''s public key cannot send alerts';
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000001', false);
do $$
begin
  perform push_recipients('coaches', 'caller_check', null);
  raise notice 'FAIL: a signed-in runner passed the alert caller check';
exception when insufficient_privilege then
  raise notice 'PASS: a signed-in runner cannot send alerts';
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- 0043: meeting alerts, reminders, changing a time, and asking for one.
-- Liked Runner (01) and Liked Parent (02) are one family; Other Runner (03)
-- is not theirs. Bela and Second Coach (04) open the times.
-- ---------------------------------------------------------------------------
update profiles set push_token = 'ExponentPushToken[bela]' where id = 'aaaaaaaa-1111-1111-1111-111111111111';
update profiles set push_token = 'ExponentPushToken[coach2]' where id = 'c9000000-0000-0000-0000-000000000004';
insert into meeting_slots (id, starts_at, duration_minutes, mode, location, created_by) values
  ('c9300000-0000-0000-0000-000000000001', now() + interval '1 day', 30, 'in_person', 'Veterans Park', 'aaaaaaaa-1111-1111-1111-111111111111'),
  ('c9300000-0000-0000-0000-000000000002', now() + interval '2 days', 30, 'phone', null, 'aaaaaaaa-1111-1111-1111-111111111111'),
  ('c9300000-0000-0000-0000-000000000003', now() + interval '3 days', 30, 'video', null, 'c9000000-0000-0000-0000-000000000004');
-- Booked a day ago, starting in 45 minutes: due a reminder. Booked just now,
-- starting in 30: not, since the confirmation has only just gone out.
insert into meeting_slots (id, starts_at, duration_minutes, mode, created_by, booked_for, booked_by, booked_at) values
  ('c9300000-0000-0000-0000-000000000004', now() + interval '45 minutes', 30, 'phone', 'aaaaaaaa-1111-1111-1111-111111111111',
   'c9000000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000002', now() - interval '1 day'),
  ('c9300000-0000-0000-0000-000000000005', now() + interval '30 minutes', 30, 'phone', 'aaaaaaaa-1111-1111-1111-111111111111',
   'c9000000-0000-0000-0000-000000000003', 'c9000000-0000-0000-0000-000000000003', now());

-- The parent books the first time for their runner.
delete from push_outbox;
set role authenticated;
select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000002', false);
select book_meeting_slot('c9300000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001', 'Race plan') is not null as booked;
reset role;

do $$
declare v jsonb;
begin
  select jsonb_agg(m) into v from (select jsonb_array_elements(messages) m from push_outbox) x;
  if v @> '[{"to": "ExponentPushToken[bela]", "title": "New booking: Liked Runner"}]'
     and exists (select 1 from jsonb_array_elements(v) m where m->>'to' = 'ExponentPushToken[bela]'
                  and m->>'body' like '% at %· In person at Veterans Park. Topic: Race plan')
  then raise notice 'PASS: the coach who opened a time is told when a family books it';
  else raise notice 'FAIL: no booking alert for the coach: %', v;
  end if;
  if exists (select 1 from jsonb_array_elements(v) m where m->>'to' = 'ExponentPushToken[runner]' and m->>'body' like 'Your meeting is %')
     and exists (select 1 from jsonb_array_elements(v) m where m->>'to' = 'ExponentPushToken[parent]' and m->>'body' like 'Liked''s meeting is %')
     and not exists (select 1 from jsonb_array_elements(v) m where m->>'to' = 'ExponentPushToken[coach2]')
  then raise notice 'PASS: the runner and their parent get a booking confirmation, and no other coach is told';
  else raise notice 'FAIL: wrong booking confirmations: %', v;
  end if;
end $$;

-- Another family cannot move it.
set role authenticated;
select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000003', false);
do $$
begin
  perform move_meeting_booking('c9300000-0000-0000-0000-000000000001', 'c9300000-0000-0000-0000-000000000002');
  raise notice 'FAIL: another family moved someone else''s meeting';
exception when others then
  raise notice 'PASS: another family cannot move someone else''s meeting';
end $$;

-- The parent moves it to Second Coach's time.
reset role;
delete from push_outbox;
set role authenticated;
select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000002', false);
select (move_meeting_booking('c9300000-0000-0000-0000-000000000001', 'c9300000-0000-0000-0000-000000000003')).topic as moved_topic;
reset role;

do $$
declare v jsonb;
begin
  if (select booked_for from meeting_slots where id = 'c9300000-0000-0000-0000-000000000001') is null
     and (select booked_for = 'c9000000-0000-0000-0000-000000000001' and topic = 'Race plan'
            from meeting_slots where id = 'c9300000-0000-0000-0000-000000000003')
  then raise notice 'PASS: changing the time takes the new one and frees the old one, keeping the topic';
  else raise notice 'FAIL: changing the time left the bookings wrong';
  end if;
  select jsonb_agg(m) into v from (select jsonb_array_elements(messages) m from push_outbox) x;
  if v @> '[{"to": "ExponentPushToken[coach2]", "title": "Meeting moved: Liked Runner"}]'
     and v @> '[{"to": "ExponentPushToken[bela]", "title": "Cancelled: Liked Runner"}]'
     and v @> '[{"to": "ExponentPushToken[parent]", "title": "Meeting moved"}]'
  then raise notice 'PASS: both coaches and the family hear about a changed time';
  else raise notice 'FAIL: wrong alerts for a changed time: %', v;
  end if;
end $$;

-- A time someone else holds cannot be moved into, and nothing changes.
set role authenticated;
select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000002', false);
select book_meeting_slot('c9300000-0000-0000-0000-000000000002', 'c9000000-0000-0000-0000-000000000005', null) is not null as booked_for_mo;
do $$
begin
  perform move_meeting_booking('c9300000-0000-0000-0000-000000000003', 'c9300000-0000-0000-0000-000000000002');
  raise notice 'FAIL: a booking was moved onto a taken time';
exception when others then
  raise notice 'PASS: a booking cannot move onto a taken time (%)', sqlerrm;
end $$;
-- The parent cancels; Second Coach is told.
reset role;
delete from push_outbox;
set role authenticated;
select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000002', false);
select cancel_meeting_booking('c9300000-0000-0000-0000-000000000003') is not null as cancelled;
reset role;

do $$
begin
  if (select booked_for from meeting_slots where id = 'c9300000-0000-0000-0000-000000000002') = 'c9000000-0000-0000-0000-000000000005'
     and exists (select 1 from push_outbox
                  where messages @> '[{"to": "ExponentPushToken[coach2]", "title": "Cancelled: Liked Runner"}]')
  then raise notice 'PASS: a family cancelling tells the coach, and a failed move changes nothing';
  else raise notice 'FAIL: cancel alert missing or a failed move changed a booking';
  end if;
end $$;

-- The hour-before reminder.
do $$
declare v jsonb;
begin
  v := queue_meeting_reminders(now());
  if exists (select 1 from jsonb_array_elements(v) m
              where m->>'to' = 'ExponentPushToken[runner]' and m->>'title' like 'Meeting with Coach at %')
     and exists (select 1 from jsonb_array_elements(v) m
                  where m->>'to' = 'ExponentPushToken[parent]' and m->>'title' like 'Liked''s meeting with Coach at %')
     and (select reminded_at is not null from meeting_slots where id = 'c9300000-0000-0000-0000-000000000004')
     and (select reminded_at is null from meeting_slots where id = 'c9300000-0000-0000-0000-000000000005')
  then raise notice 'PASS: families are reminded about an hour ahead, but not about a time they just booked';
  else raise notice 'FAIL: wrong reminders: %', v;
  end if;
  if not exists (select 1 from jsonb_array_elements(queue_meeting_reminders(now())) m
                  where m->>'to' = 'ExponentPushToken[runner]')
  then raise notice 'PASS: a meeting is reminded about once';
  else raise notice 'FAIL: a meeting was reminded about twice';
  end if;
  update meeting_slots set starts_at = starts_at + interval '5 minutes' where id = 'c9300000-0000-0000-0000-000000000004';
  if (select reminded_at is null from meeting_slots where id = 'c9300000-0000-0000-0000-000000000004')
  then raise notice 'PASS: moving a meeting''s time earns it a fresh reminder';
  else raise notice 'FAIL: a moved meeting kept its old reminder';
  end if;
end $$;

-- Asking for a time.
delete from push_outbox;
set role authenticated;
select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000002', false);
select (request_meeting_time('c9000000-0000-0000-0000-000000000001', '  Weekday evenings after 6  ')).message as asked;
reset role;

do $$
begin
  if (select messages @> '[{"to": "ExponentPushToken[bela]", "title": "Meeting request: Liked Runner"}]'
             and messages @> '[{"to": "ExponentPushToken[coach2]"}]'
             and not messages @> '[{"to": "ExponentPushToken[parent]"}]'
        from push_outbox)
  then raise notice 'PASS: a request for a time goes to the coaches and nobody else';
  else raise notice 'FAIL: wrong alerts for a request: %', (select messages from push_outbox);
  end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000003', false);
do $$
begin
  if (select count(*) from meeting_requests where athlete_id = 'c9000000-0000-0000-0000-000000000001') = 0
  then raise notice 'PASS: another family cannot see a request';
  else raise notice 'FAIL: another family saw someone else''s request';
  end if;
  perform request_meeting_time('c9000000-0000-0000-0000-000000000001', 'Any time');
  raise notice 'FAIL: someone asked for a time for another family''s runner';
exception when others then
  raise notice 'PASS: nobody can ask for a time for another family''s runner';
end $$;
do $$
begin
  insert into meeting_requests (athlete_id, requested_by, message)
  values ('c9000000-0000-0000-0000-000000000003', 'c9000000-0000-0000-0000-000000000003', 'Direct');
  raise notice 'FAIL: the app wrote a request directly';
exception when others then
  raise notice 'PASS: requests are only written through request_meeting_time()';
end $$;
do $$
begin
  perform push_send('[{"to": "ExponentPushToken[anyone]", "title": "Fake"}]');
  raise notice 'FAIL: the app could send a push itself';
exception when insufficient_privilege then
  raise notice 'PASS: the app cannot send pushes itself';
end $$;

select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000002', false);
do $$
declare v_id uuid;
begin
  perform request_meeting_time('c9000000-0000-0000-0000-000000000001', 'Saturday morning');
  perform request_meeting_time('c9000000-0000-0000-0000-000000000001', 'Sunday afternoon');
  begin
    perform request_meeting_time('c9000000-0000-0000-0000-000000000001', 'One more');
    raise notice 'FAIL: a family could ask more than three times a day';
  exception when others then
    raise notice 'PASS: a family can ask at most three times a day';
  end;
  select id into v_id from meeting_requests limit 1;
  begin
    perform set_meeting_request_handled(v_id, true);
    raise notice 'FAIL: a parent ticked off a request';
  exception when others then
    raise notice 'PASS: only coaches tick off requests';
  end;
end $$;

select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000004', false);
do $$
declare v_id uuid;
begin
  select id into v_id from meeting_requests order by created_at limit 1;
  if (set_meeting_request_handled(v_id, true)).handled_by = 'c9000000-0000-0000-0000-000000000004'
     and (select count(*) from meeting_requests) = 3
  then raise notice 'PASS: a coach sees every request and can tick one off';
  else raise notice 'FAIL: a coach could not see or tick off requests';
  end if;
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- A one-on-one client also in the summer clinic (0044).
--
-- Lena (cccc…) is a one-on-one client with parent Jo (dddd…1111); Maya
-- (dddd…) is another one-on-one client. Staff mark Lena as in the clinic,
-- and she and Jo see clinic content on top of her own; Maya still does not.
-- The coach is the one from the meeting tests (c9…0004): the first coach
-- deleted their account earlier on.
-- ---------------------------------------------------------------------------

set role authenticated;

select set_config('request.jwt.claim.sub', :solo, false);
do $$
begin
  update profiles set in_clinic = true where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  raise notice 'FAIL: a client put themselves in the clinic';
exception when insufficient_privilege then
  raise notice 'PASS: a client cannot put themselves in the clinic';
end $$;
do $$
begin
  perform set_in_clinic('cccccccc-cccc-cccc-cccc-cccccccccccc', true);
  raise notice 'FAIL: a client used set_in_clinic()';
exception when others then
  raise notice 'PASS: only coaches can use set_in_clinic()';
end $$;

select set_config('request.jwt.claim.sub', :soloparent, false);
do $$
begin
  perform set_in_clinic('cccccccc-cccc-cccc-cccc-cccccccccccc', true);
  raise notice 'FAIL: a parent put their runner in the clinic';
exception when others then
  raise notice 'PASS: a parent cannot put their runner in the clinic';
end $$;

select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000004', false);
do $$
begin
  perform set_in_clinic('22222222-2222-2222-2222-222222222222', true);
  raise notice 'FAIL: set_in_clinic() changed a clinic athlete';
exception when others then
  raise notice 'PASS: set_in_clinic() is only for one-on-one clients';
end $$;
do $$
begin
  if (set_in_clinic('cccccccc-cccc-cccc-cccc-cccccccccccc', true)).in_clinic
     and (select role from profiles where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc') = 'private_client'
  then raise notice 'PASS: a coach puts a one-on-one client in the clinic, role unchanged';
  else raise notice 'FAIL: set_in_clinic() did not set the flag, or changed the role';
  end if;
end $$;

select set_config('request.jwt.claim.sub', :solo, false);
do $$
declare n_clinic int; n_private int; n_practice int; n_staff int;
begin
  select count(*) into n_clinic from announcements where id = 'd0000000-0000-0000-0000-000000000001';
  select count(*) into n_private from announcements where id = 'd0000000-0000-0000-0000-000000000002';
  select count(*) into n_practice from practices where id = 'd0000000-0000-0000-0000-000000000011';
  select count(*) into n_staff from announcements where id = 'd0000000-0000-0000-0000-000000000003';
  if n_clinic = 1 and n_private = 1 and n_practice = 1 and n_staff = 0
  then raise notice 'PASS: a client in the clinic sees clinic and one-on-one content, not staff';
  else raise notice 'FAIL: client in the clinic saw clinic %, private %, practice %, staff %',
       n_clinic, n_private, n_practice, n_staff;
  end if;
end $$;

select set_config('request.jwt.claim.sub', :soloparent, false);
do $$
begin
  if (select count(*) from announcements where id = 'd0000000-0000-0000-0000-000000000001') = 1
  then raise notice 'PASS: their parent sees clinic content too';
  else raise notice 'FAIL: the parent of a client in the clinic did not see clinic content';
  end if;
end $$;

select set_config('request.jwt.claim.sub', :solo2, false);
do $$
begin
  if (select count(*) from announcements where id = 'd0000000-0000-0000-0000-000000000001') = 0
  then raise notice 'PASS: other one-on-one clients still see no clinic content';
  else raise notice 'FAIL: another one-on-one client saw clinic content';
  end if;
end $$;

reset role;
do $$
begin
  if exists (select 1 from push_recipients('clinic', 'announcements')
              where profile_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc')
  then raise notice 'PASS: clinic alerts reach a client in the clinic';
  else raise notice 'FAIL: a client in the clinic gets no clinic alerts';
  end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', 'c9000000-0000-0000-0000-000000000004', false);
select set_in_clinic(:solo, false) is not null as switched_off \gset
select set_config('request.jwt.claim.sub', :solo, false);
do $$
begin
  if (select count(*) from announcements where id = 'd0000000-0000-0000-0000-000000000001') = 0
  then raise notice 'PASS: switching it off takes clinic content away again';
  else raise notice 'FAIL: clinic content stayed after switching it off';
  end if;
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- Coach reminders (0045).
--
-- Two coaches (…01 sends, …02 does not), a clinic runner and parent (…03,
-- …04), a one-on-one runner and parent (…05, …06), and a clinic runner who
-- switched coach reminders off (…07). Other tests' people have phones too,
-- so the checks look only at these.
-- ---------------------------------------------------------------------------

reset role;
insert into auth.users (id) values
  ('a7000000-0000-0000-0000-000000000001'), ('a7000000-0000-0000-0000-000000000002'),
  ('a7000000-0000-0000-0000-000000000003'), ('a7000000-0000-0000-0000-000000000004'),
  ('a7000000-0000-0000-0000-000000000005'), ('a7000000-0000-0000-0000-000000000006'),
  ('a7000000-0000-0000-0000-000000000007');
insert into profiles (id, full_name, role, push_token) values
  ('a7000000-0000-0000-0000-000000000001', 'Reese Carter', 'coach',          'ExponentPushToken[r-coach1]'),
  ('a7000000-0000-0000-0000-000000000002', 'Dana Cole',    'coach',          'ExponentPushToken[r-coach2]'),
  ('a7000000-0000-0000-0000-000000000003', 'Ari Shaw',     'athlete',        'ExponentPushToken[r-a]'),
  ('a7000000-0000-0000-0000-000000000004', 'Pat Shaw',     'parent',         'ExponentPushToken[r-pa]'),
  ('a7000000-0000-0000-0000-000000000005', 'Bo Lane',      'private_client', 'ExponentPushToken[r-b]'),
  ('a7000000-0000-0000-0000-000000000006', 'Kim Lane',     'parent',         'ExponentPushToken[r-pb]'),
  ('a7000000-0000-0000-0000-000000000007', 'Cy Park',      'athlete',        'ExponentPushToken[r-c]');
update profiles set notification_prefs = notification_prefs || '{"coach_reminders": false}'::jsonb
 where id = 'a7000000-0000-0000-0000-000000000007';
insert into guardian_links (athlete_id, guardian_id) values
  ('a7000000-0000-0000-0000-000000000003', 'a7000000-0000-0000-0000-000000000004'),
  ('a7000000-0000-0000-0000-000000000005', 'a7000000-0000-0000-0000-000000000006');

-- Who each choice reaches, by the last two digits of the id.
create function pg_temp.reached(p_audience audience, p_athletes uuid[], p_reach text)
returns text language sql as $$
  select coalesce(string_agg(right(profile_id::text, 2), ',' order by profile_id), '')
    from reminder_targets('a7000000-0000-0000-0000-000000000001', p_audience, p_athletes, p_reach)
   where profile_id::text like 'a7000000-%';
$$;

do $$
declare
  v_a uuid[] := array['a7000000-0000-0000-0000-000000000003']::uuid[];
begin
  if pg_temp.reached('everyone', null, 'both') = '02,03,04,05,06'
  then raise notice 'PASS: "everyone" reaches every phone but the sender''s and those switched off';
  else raise notice 'FAIL: everyone reached %', pg_temp.reached('everyone', null, 'both');
  end if;

  if pg_temp.reached('clinic', null, 'both') = '03,04'
     and pg_temp.reached('clinic', null, 'parents') = '04'
     and pg_temp.reached('clinic', null, 'runners') = '03'
  then raise notice 'PASS: a clinic reminder goes to runners, parents, or both, as chosen';
  else raise notice 'FAIL: clinic reached %, parents %, runners %',
       pg_temp.reached('clinic', null, 'both'), pg_temp.reached('clinic', null, 'parents'),
       pg_temp.reached('clinic', null, 'runners');
  end if;

  if pg_temp.reached('private', null, 'both') = '05,06'
     and pg_temp.reached('coaches', null, 'both') = '02'
  then raise notice 'PASS: one-on-one and coaches-only reminders stay in their group';
  else raise notice 'FAIL: private reached %, coaches %',
       pg_temp.reached('private', null, 'both'), pg_temp.reached('coaches', null, 'both');
  end if;

  if pg_temp.reached(null, v_a, 'both') = '03,04'
     and pg_temp.reached(null, v_a, 'parents') = '04'
  then raise notice 'PASS: a picked runner''s reminder goes to them and their parents, or the parents';
  else raise notice 'FAIL: picked reached %, parents %',
       pg_temp.reached(null, v_a, 'both'), pg_temp.reached(null, v_a, 'parents');
  end if;
end $$;

set role authenticated;

select set_config('request.jwt.claim.sub', 'a7000000-0000-0000-0000-000000000003', false);
do $$
begin
  perform send_reminder('Free pizza', 'everyone', null, 'both');
  raise notice 'FAIL: a runner sent a reminder';
exception when others then
  if sqlerrm like 'Only coaches%' then raise notice 'PASS: runners cannot send reminders';
  else raise notice 'FAIL: runner send refused for the wrong reason: %', sqlerrm; end if;
end $$;
do $$
begin
  perform reminder_targets(null, 'everyone', null, 'both');
  raise notice 'FAIL: the app could list who has a phone';
exception when insufficient_privilege then
  raise notice 'PASS: the app cannot list who has a phone';
end $$;

select set_config('request.jwt.claim.sub', 'a7000000-0000-0000-0000-000000000004', false);
do $$
begin
  perform reminder_reach('clinic', null, 'both');
  raise notice 'FAIL: a parent counted phones';
exception when others then
  if sqlerrm like 'Only coaches%' then raise notice 'PASS: parents cannot use reminders at all';
  else raise notice 'FAIL: parent refused for the wrong reason: %', sqlerrm; end if;
end $$;

select set_config('request.jwt.claim.sub', 'a7000000-0000-0000-0000-000000000001', false);
do $$
begin
  insert into coach_reminders (sent_by, body, audience, reach)
  values ('a7000000-0000-0000-0000-000000000001', 'Direct', 'everyone', 'both');
  raise notice 'FAIL: the app wrote a reminder directly';
exception when others then
  raise notice 'PASS: reminders are only written through send_reminder()';
end $$;
do $$
declare v coach_reminders;
begin
  if reminder_reach('clinic', null, 'parents') >= 1 then
    raise notice 'PASS: a coach sees how many phones a reminder will reach';
  else raise notice 'FAIL: the reach count was empty';
  end if;
  v := send_reminder('  Bring water and a hat tomorrow.  ', 'clinic', null, 'both');
  if v.body = 'Bring water and a hat tomorrow.' and v.recipients >= 2 and v.audience = 'clinic'
     and v.sent_by = 'a7000000-0000-0000-0000-000000000001'
  then raise notice 'PASS: a coach sends a reminder, and it is recorded';
  else raise notice 'FAIL: reminder row was %', row_to_json(v);
  end if;
end $$;
do $$
begin
  perform send_reminder('Just you', null, array['a7000000-0000-0000-0000-000000000003']::uuid[], 'runners');
  raise notice 'FAIL: a reminder went to a picked runner without their parents';
exception when others then
  if sqlerrm like '%also goes to their parents%'
  then raise notice 'PASS: a picked runner''s reminder always goes to their parents too';
  else raise notice 'FAIL: runners-only pick refused for the wrong reason: %', sqlerrm; end if;
end $$;
do $$
begin
  perform send_reminder('Hi', null, array['a7000000-0000-0000-0000-000000000004']::uuid[], 'both');
  raise notice 'FAIL: a parent was picked as a runner';
exception when others then
  if sqlerrm like 'Pick runners%' then raise notice 'PASS: only runners can be picked';
  else raise notice 'FAIL: parent pick refused for the wrong reason: %', sqlerrm; end if;
end $$;
do $$
declare v_empty text; v_long text;
begin
  begin
    perform send_reminder('   ', 'everyone', null, 'both');
  exception when others then v_empty := sqlerrm;
  end;
  begin
    perform send_reminder(repeat('x', 241), 'everyone', null, 'both');
  exception when others then v_long := sqlerrm;
  end;
  if v_empty like 'Write the reminder%' and v_long like 'Keep a reminder under 240%'
  then raise notice 'PASS: a reminder must be 1 to 240 characters';
  else raise notice 'FAIL: empty gave %, long gave %', v_empty, v_long;
  end if;
end $$;

select set_config('request.jwt.claim.sub', 'a7000000-0000-0000-0000-000000000003', false);
do $$
begin
  if (select count(*) from coach_reminders) = 0
  then raise notice 'PASS: families never see the record of reminders';
  else raise notice 'FAIL: a runner read the reminders record';
  end if;
end $$;

select set_config('request.jwt.claim.sub', 'a7000000-0000-0000-0000-000000000002', false);
do $$
begin
  if (select count(*) from coach_reminders where sent_by = 'a7000000-0000-0000-0000-000000000001') = 1
  then raise notice 'PASS: every coach sees what the others sent';
  else raise notice 'FAIL: another coach could not see the record';
  end if;
end $$;

reset role;
do $$
declare v jsonb;
begin
  select messages into v from push_outbox order by id desc limit 1;
  if v @> '[{"to": "ExponentPushToken[r-a]", "title": "Coach Reese", "body": "Bring water and a hat tomorrow."}]'
     and v @> '[{"to": "ExponentPushToken[r-pa]"}]'
     and not v @> '[{"to": "ExponentPushToken[r-c]"}]'
     and not v @> '[{"to": "ExponentPushToken[r-coach1]"}]'
     and not v @> '[{"to": "ExponentPushToken[r-b]"}]'
  then raise notice 'PASS: the push says who it is from and goes only where it should';
  else raise notice 'FAIL: the push was %', v;
  end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', 'a7000000-0000-0000-0000-000000000001', false);
-- Nine more make ten in the hour; the eleventh is refused.
do $$
declare v_error text;
begin
  for i in 1..9 loop
    perform send_reminder('Reminder ' || i, 'coaches', null, 'both');
  end loop;
  begin
    perform send_reminder('One too many', 'coaches', null, 'both');
  exception when others then v_error := sqlerrm;
  end;
  if v_error like 'That is 10 reminders%'
     and (select count(*) from coach_reminders
           where sent_by = 'a7000000-0000-0000-0000-000000000001') = 10
  then raise notice 'PASS: at most 10 reminders an hour';
  else raise notice 'FAIL: the eleventh reminder gave %', coalesce(v_error, 'no error');
  end if;
end $$;
reset role;
