-- Who has opened a Learn session, so the coaches can see how many people
-- viewed each one.
--
-- One row per person per session, made the first time they open it; opening
-- it again changes nothing, so the count is people, not taps. A person records
-- only their own view, and only of a session they can see: the insert policy
-- asks posts, whose own policy (0013) holds the audience rules. Nobody edits or
-- deletes a view.
--
-- Staff read the totals through lesson_view_counts(), which leaves the coaches'
-- own views out and adds the "marked done" count from lesson_completions
-- (0015) beside them. A runner or parent sees only their own family's views,
-- as with completions.

create table lesson_views (
  post_id uuid not null references posts on delete cascade,
  profile_id uuid not null references profiles on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (post_id, profile_id)
);

create index on lesson_views (profile_id);

comment on table lesson_views is
  'The first time each person opened a Learn session. Counted for the coaches by lesson_view_counts().';

alter table lesson_views enable row level security;

create policy lesson_views_select on lesson_views for select
  using (can_view_athlete(auth.uid(), profile_id));

create policy lesson_views_insert on lesson_views for insert
  with check (
    profile_id = auth.uid()
    and exists (select 1 from posts p where p.id = lesson_views.post_id)
  );

-- Per session: how many people opened it (runners and parents separately),
-- and how many marked it done. Staff only; anyone else gets no rows.
create or replace function lesson_view_counts()
returns table (post_id uuid, viewers int, runners int, parents int, done int)
language sql stable security definer set search_path = public as $$
  select
    p.id,
    (select count(*) from lesson_views v join profiles pr on pr.id = v.profile_id
      where v.post_id = p.id and pr.role not in ('admin', 'coach'))::int,
    (select count(*) from lesson_views v join profiles pr on pr.id = v.profile_id
      where v.post_id = p.id and pr.role in ('athlete', 'private_client'))::int,
    (select count(*) from lesson_views v join profiles pr on pr.id = v.profile_id
      where v.post_id = p.id and pr.role = 'parent')::int,
    (select count(*) from lesson_completions c join profiles pr on pr.id = c.profile_id
      where c.post_id = p.id and pr.role not in ('admin', 'coach'))::int
  from posts p
  where is_coach(auth.uid());
$$;

revoke all on function lesson_view_counts() from public, anon;
grant execute on function lesson_view_counts() to authenticated;
