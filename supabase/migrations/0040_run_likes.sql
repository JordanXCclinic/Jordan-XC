-- Coaches like a run: a thumbs-up that tells the runner a coach saw it.
--
-- One like per coach per run. Staff add and take back their own likes, and
-- nobody else adds any. The runner and their parents see the likes on the
-- runner's runs; another family sees none, because the select policy asks
-- workout_logs, whose own policy (0001) is can_view_athlete.
--
-- A runner cannot read staff profiles (profiles_select, 0001), so the coach's
-- name is copied onto the like as it is made, so the runner can see who saw
-- their run. A trigger fills it from the coach's own profile rather than
-- trusting the app, so a like only ever carries the name of the coach who made it.

create table run_likes (
  log_id uuid not null references workout_logs on delete cascade,
  coach_id uuid not null references profiles on delete cascade,
  coach_name text not null default '',
  created_at timestamptz not null default now(),
  primary key (log_id, coach_id)
);

create index on run_likes (coach_id);

comment on table run_likes is
  'A coach''s thumbs-up on a logged run, seen by the runner and their parents.';
comment on column run_likes.coach_name is
  'The coach''s name when they liked the run, filled by trigger: runners cannot read staff profiles.';

create or replace function run_likes_fill_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select coalesce(full_name, '') into new.coach_name from profiles where id = new.coach_id;
  new.coach_name := coalesce(new.coach_name, '');
  new.created_at := now();
  return new;
end;
$$;

revoke all on function run_likes_fill_name() from public, anon, authenticated;

create trigger run_likes_fill_name
  before insert on run_likes
  for each row execute function run_likes_fill_name();

alter table run_likes enable row level security;

create policy run_likes_select on run_likes for select
  using (exists (select 1 from workout_logs l where l.id = run_likes.log_id));

create policy run_likes_insert on run_likes for insert
  with check (is_coach(auth.uid()) and coach_id = auth.uid());

create policy run_likes_delete on run_likes for delete
  using (is_coach(auth.uid()) and coach_id = auth.uid());
