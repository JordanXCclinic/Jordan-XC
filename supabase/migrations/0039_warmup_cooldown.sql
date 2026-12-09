-- Warm-up and cool-down on a logged run.
--
-- A workout day is three runs in one: the warm-up, the workout, the cool-down.
-- A runner can now log the warm-up and cool-down with their own miles and
-- time (so each gets its own pace), beside the workout's distance and time in
-- distance_miles and duration_seconds. The day's miles are all three added
-- together; the app adds them wherever it totals a week.
alter table workout_logs
  add column warmup_miles numeric(5, 2)
    constraint workout_logs_warmup_miles_positive check (warmup_miles > 0),
  add column warmup_seconds int
    constraint workout_logs_warmup_seconds_positive check (warmup_seconds > 0),
  add column cooldown_miles numeric(5, 2)
    constraint workout_logs_cooldown_miles_positive check (cooldown_miles > 0),
  add column cooldown_seconds int
    constraint workout_logs_cooldown_seconds_positive check (cooldown_seconds > 0);

comment on column workout_logs.warmup_miles is
  'Warm-up miles, apart from the workout in distance_miles. The day''s total is distance + warm-up + cool-down.';
comment on column workout_logs.warmup_seconds is 'Warm-up time in seconds.';
comment on column workout_logs.cooldown_miles is 'Cool-down miles, apart from the workout in distance_miles.';
comment on column workout_logs.cooldown_seconds is 'Cool-down time in seconds.';
