-- Checking meetings off.
--
-- The coach ticks a meeting off once it is dealt with: a call that has
-- happened, or an open time they no longer want to offer. A ticked-off meeting
-- leaves the coach's list (until they look at what they have checked off), the
-- runner's Home tab, and the family's meetings page. A ticked-off open time can
-- no longer be booked, so nobody claims a time the coach has stopped watching.
--
-- Only staff write meeting_slots (0005), so only staff tick things off.

alter table meeting_slots add column done_at timestamptz;

comment on column meeting_slots.done_at is
  'When the coach checked this meeting off. Set, it is hidden from families and cannot be booked.';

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

  return v_slot;
end;
$$;

revoke all on function book_meeting_slot(uuid, uuid, text) from public, anon;
grant execute on function book_meeting_slot(uuid, uuid, text) to authenticated;
