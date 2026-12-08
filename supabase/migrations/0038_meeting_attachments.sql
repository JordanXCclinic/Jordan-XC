-- Things the coach shares with a meeting: links, and PDFs.
--
-- A meeting can carry any number of them, each a link (a web address) or a
-- file in the private meeting-files bucket. Whoever can see the meeting sees
-- what is shared with it, and nobody else: the select policy asks
-- meeting_slots, whose own policy (0005) already limits a booked meeting to
-- staff and that runner's family, and leaves an open time to every family.
-- Only staff share things, so a family never uploads anything (no
-- user-generated content; see CLAUDE.md on App Store Guideline 1.2).

insert into storage.buckets (id, name, public)
values ('meeting-files', 'meeting-files', false)
on conflict (id) do nothing;

create table meeting_attachments (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references meeting_slots on delete cascade,
  title text not null
    constraint meeting_attachments_title_length check (char_length(btrim(title)) between 1 and 120),
  url text
    constraint meeting_attachments_url_is_web check (url ~* '^https?://[^\s]+$' and char_length(url) <= 2000),
  storage_path text unique
    constraint meeting_attachments_path_length check (char_length(storage_path) <= 300),
  created_by uuid references profiles on delete set null,
  created_at timestamptz not null default now(),
  constraint meeting_attachments_link_or_file check ((url is null) <> (storage_path is null))
);

create index on meeting_attachments (slot_id);

comment on table meeting_attachments is
  'Links and PDFs the coach shares with a meeting; seen by whoever can see the meeting.';

alter table meeting_attachments enable row level security;

create policy meeting_attachments_select on meeting_attachments for select
  using (exists (select 1 from meeting_slots s where s.id = meeting_attachments.slot_id));

create policy meeting_attachments_write on meeting_attachments for all
  using (is_coach(auth.uid())) with check (is_coach(auth.uid()));

-- Storage mirrors the table: a file is readable by whoever can see the
-- attachment row that points at it, and only staff write.
create policy "meeting files are readable by who can see the meeting"
  on storage.objects for select
  using (
    bucket_id = 'meeting-files'
    and exists (select 1 from meeting_attachments a where a.storage_path = objects.name)
  );

create policy "meeting files are written by staff"
  on storage.objects for insert
  with check (bucket_id = 'meeting-files' and is_coach(auth.uid()));

create policy "meeting files are removed by staff"
  on storage.objects for delete
  using (bucket_id = 'meeting-files' and is_coach(auth.uid()));
