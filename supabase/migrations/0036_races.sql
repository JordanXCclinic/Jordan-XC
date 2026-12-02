-- Races on a training plan.
--
-- The coach marks a day on a plan as a race: the meet, and each event the
-- runner is entered in with its heat and hip number. A race is still a
-- workouts row (same day slot, same visibility), with race set. It is never a
-- rest day and has no splits: its times are one per event.
--
-- The runner logs it like any workout, with a time for each event they ran,
-- in the order of the events, kept to the hundredth of a second, plus their
-- notes. A blank event (scratched, not run) is a null in its place.

create or replace function race_events_valid(p_events jsonb)
returns boolean
language sql immutable as $$
  select jsonb_typeof(p_events) = 'array'
     and jsonb_array_length(p_events) between 1 and 10
     and not exists (
       select 1
         from jsonb_array_elements(p_events) as e(item)
        where jsonb_typeof(e.item) <> 'object'
           or jsonb_typeof(e.item -> 'event') is distinct from 'string'
           or char_length(btrim(e.item ->> 'event')) not between 1 and 40
           or (e.item ? 'heat' and jsonb_typeof(e.item -> 'heat') not in ('string', 'null'))
           or char_length(coalesce(e.item ->> 'heat', '')) > 20
           or (e.item ? 'hip' and jsonb_typeof(e.item -> 'hip') not in ('string', 'null'))
           or char_length(coalesce(e.item ->> 'hip', '')) > 10
     );
$$;

alter table workouts
  add column race boolean not null default false,
  add column meet text
    constraint workouts_meet_length check (char_length(meet) <= 120),
  add column race_events jsonb;

alter table workouts
  add constraint workouts_race_is_not_rest check (not (race and rest)),
  add constraint workouts_race_has_meet check (not race or char_length(btrim(coalesce(meet, ''))) > 0),
  add constraint workouts_race_events_only_on_races check (race_events is null or race),
  add constraint workouts_race_events_valid check (race_events is null or race_events_valid(race_events)),
  add constraint workouts_race_has_no_splits check (not race or split_count is null);

comment on column workouts.race is
  'A race day on the plan: the meet and its events, logged with a time per event.';
comment on column workouts.meet is 'The meet''s name, for a race.';
comment on column workouts.race_events is
  'The runner''s events at the meet, in order: [{"event": "1600m", "heat": "2", "hip": "7"}].';

alter table workout_logs
  add column race_seconds numeric(8, 2)[]
    constraint workout_logs_race_seconds_valid check (
      race_seconds is null
      or (
        cardinality(race_seconds) between 1 and 10
        and cardinality(array_remove(race_seconds, null)) >= 1
        and 0 < all (array_remove(race_seconds, null))
      )
    );

comment on column workout_logs.race_seconds is
  'A race''s time for each event, in the order of the workout''s race_events, in seconds to the hundredth. Null in a place: that event was not run.';
