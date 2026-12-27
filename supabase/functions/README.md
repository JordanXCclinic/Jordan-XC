# Edge Functions

## `notify`

Sends a push when a coach posts an announcement, a practice, or a Learn session,
opens meeting times, sets up a call with a runner, assigns a training plan, adds
or changes a workout, or adds or changes a race.

### Changing the wording

Everything the notifications say is in one block at the top of
`notify/index.ts`, under **WHAT THE NOTIFICATIONS SAY**. Change the words
between the quote marks; the `{fill-ins}` each one can use are listed above it.
Announcements are not in the block, because they send their own title and text.

Phones get new wording only once the function is deployed again: in the
Supabase dashboard, open **Edge Functions → notify → Code**, replace the code
with the new `index.ts`, and press **Deploy**. Or, from a computer with the
Supabase CLI, run `supabase functions deploy notify`.

### Who hears about what

| Alert | Who | Throttle |
|---|---|---|
| Announcement, practice, Learn session | Whoever can see it (`push_recipients()`) | — |
| New meeting times | Families with meeting alerts on (`meeting_slot_recipients()`) | One per sitting |
| Call the coach set up | That runner and their parents (`coach_call_recipients()`) | — |
| New training plan | That runner and their parents (`assignment_recipients()`) | — |
| Workout added or changed, race changed | The plan's runners and parents (`workout_recipients()`) | Once in 30 minutes |
| Race added | The plan's runners and parents (`race_recipients()`) | None; it restarts the 30 minutes |

It resolves who to send to by calling `push_recipients()`, which calls the same
`can_see_audience()` the row-level policies use. That is deliberate: a push can
never reach someone who could not open the thing it is telling them about, and
the audience rule stays in one place.

### Who can call it

Only the database. The app's public key can reach this function too, and the
function sends whatever the webhook payload says, so it first checks that the
request carries a service key and answers anything else with 401. The
webhooks below already send the service key. A webhook set up without it
stops sending alerts rather than letting anyone in; never relax the check to
make one work, because that lets anyone with the app send families an alert.

### Deploying

```sh
supabase functions deploy notify
```

The function needs no secrets of its own — `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` are injected by the platform.

### Wiring the triggers

In the Supabase dashboard, under **Integrations → Database Webhooks**, create one
webhook per table pointing at the function. All six are HTTP POST to the `notify` function
with the service role key as the Authorization header:

| Name | Table | Events |
|---|---|---|
| `notify_announcements` | `announcements` | Insert, Update |
| `notify_practices` | `practices` | Insert, Update |
| `notify_posts` | `posts` | Insert, Update |
| `notify_meeting_slots` | `meeting_slots` | Insert |
| `notify_plan_assignments` | `plan_assignments` | Insert |
| `notify_workouts` | `workouts` | Insert, Update |

Update matters as much as Insert: a coach saves an announcement as a draft and
publishes it later, and publishing is when it becomes news. The function checks
`old_record` so republishing an already-live item does not push twice.

### Before any of this works

Push needs credentials. Run `eas credentials` and let EAS generate the APNs key
for iOS and the FCM v1 service account for Android. Without them Expo accepts
the token and delivers nothing.

### Testing it

```sh
supabase functions serve notify

curl -X POST http://localhost:54321/functions/v1/notify \
  -H 'Content-Type: application/json' \
  -d '{"type":"INSERT","table":"announcements",
       "record":{"title":"Practice moved","body":"7am at Jemison",
                 "audience":"clinic","published_at":"2026-06-01T12:00:00Z"}}'
```

A response of `{"sent":0}` with no error means the wiring is right and nobody
has notifications switched on yet.
