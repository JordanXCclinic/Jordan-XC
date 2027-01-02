@AGENTS.md

# Jordan XC Clinic

Mobile app for a summer cross country clinic for Birmingham-area youth runners,
plus a one-on-one coaching tier. Ships to the App Store and Google Play.

**The app is an information hub, not a storefront.** Registration, payment, and
the liability waiver all happen on jordanxcclinic.com. The app exists so athletes
and parents have the schedule, training, and clinic news in one place for the
summer. Do not add signup, checkout, or waiver flows here — if a feature would
duplicate the website, it belongs on the website.

## Stack

- **Expo SDK 57** / React Native 0.86 / React 19.2, TypeScript strict
- **expo-router 57** for file-based routing (versioned with the SDK, not the old 3.x/4.x line)
- **Supabase** for Postgres, auth, and storage; row-level security enforces visibility
- Web target is SPA (`output: "single"`), not static — routes are auth-gated, so
  prerendering them in Node breaks on browser globals and buys nothing.

## Access

Download the app, sign in with Apple or Google, then redeem a clinic code
issued after registering on the website, then fill in the intake form. There are
no passwords. `profiles.onboarded_at` is what says the form is done; the tab
layout redirects to `/profile-setup` until it is set.

The code carries the role, so `profiles.role` is writable only by
`redeem_invite_code()` — a SECURITY DEFINER function. Column-level grants leave
name and phone self-editable and everything else locked. Never add a client
write path to `role`; that reopens a privilege escalation the tests cover.

Athlete and parent codes share a `family_id`, and the guardian link forms
whichever of the two redeems first, so neither has to go first. Each child has
their own athlete code; brothers and sisters share one `family_id` and one
parent code (`create_family_codes_for()`, or `add_runner_to_family()` onto an
existing family), so one parent code links a parent to all of them and the
app's runner switcher does the rest. Older families may still hold one pair
per child. A signed-in parent uses `add_athlete_to_family()` for another
child's parent code, or to claim their own runner with the athlete code — which
only links and never spends the code, so a runner with a phone can still sign
in with it. A runner without a phone is set up by name with `set_up_runner()` — asked at
the parent's sign-up ("Does <name> have their own phone?" on `/profile-setup`),
with a Profile-tab card as the fallback —
which spends the family's athlete code on a **managed** runner
(`profiles.managed`): an auth user nobody signs in as, deleted with the last
parent who manages it. Neither function touches the caller's role; a managed
runner's role comes from the athlete code, as every role does.

`supabase/tests/` runs against a plain Postgres and must stay green.

## Roles

`admin` and `coach` are staff: the head coach and the assistants. They have the
same powers, including issuing codes and removing a runner from the clinic; the
two roles differ only in their label. A coach brings on another coach with
`create_coach_code()`, a single-use code whose role is `coach`, so the role still
arrives through `redeem_invite_code()`. `athlete` is a clinic participant. `private_client`
is a one-on-one coaching client — a distinct role, not a separate app or login
system. A one-on-one client who also signs up for the summer clinic keeps that
role: staff switch on `profiles.in_clinic` through `set_in_clinic()` (Coach →
Roster), and `can_see_audience()` then shows them and their parents clinic
content as well. `parent` is a guardian linked to an athlete via `guardian_links`.

`isCoach()` in `lib/types.ts` is the single check for staff permission. The Coach
tab is hidden via `href: null` for everyone else, and the screen re-checks the
role, because hiding a tab is not authorization — RLS is.

## Athletes are minors

Most users are under 18, so visibility is the thing to get right. Guardians reach
their own athlete's records through `can_view_athlete()`; coaches see everyone;
nobody else sees an athlete at all. Never widen athlete visibility without going
through that function. Be conservative about what the app collects — it needs far
less about a minor than a registration system does, and the registration system
already lives elsewhere.

`athlete_profiles` holds school, grade, goals, and an emergency contact, and it
is a separate table rather than columns on `profiles`, so that boundary is one
policy rather than a per-column argument.

**The app holds no health data at all** — no injuries, conditions, allergies or
medication. The coach handles all of it with parents directly. A test asserts
the schema has nowhere to put any of it, and both stores are told the app
collects no health data on that basis. Adding such a field back is not a small
change: it breaks that test and makes the store declarations wrong until they
are updated in the same commit.

Staff reads of an intake form go through `staff_view_athlete_profile()`, which
writes an `audit_log` row. Read the table directly and that record is lost.

Photos are the clinic's own pictures of minors: staff post, the bucket is
private, and the app hands out short-lived signed URLs, never a public link.
Athlete and parent uploads would make this user-generated content and pull in
App Store Guideline 1.2 (reporting, blocking, moderation) — do not add them
without building that first.

## Conventions

- Screens live in `app/`, shared UI in `components/`, data and domain logic in `lib/`.
- Colours, spacing, type, and shadows come from `lib/theme.ts`. Screens pick a
  role (`type.heading`, `colors.primary`) rather than a raw hex or font size.
- Every screen must render before a backend exists — check `isSupabaseConfigured`
  and show an empty state rather than crashing or hanging.
- Schema changes go in `supabase/migrations/` as a new numbered file, never by
  editing an applied migration.
- Run `npm run typecheck` before committing.
- `website/` holds paste-in code for the Squarespace site (jordanxcclinic.com), not
  app code. Edit `website/home-src/` and rebuild with its `build.py`.

## Vocabulary

A **practice** is a scheduled session. A **training plan** contains **workouts**
keyed by week and day, assigned to an athlete via **plan_assignments**. A **race** is a workout with
`race` set: a `meet` and its `race_events` (event, heat, hip number), logged with
one time per event in `workout_logs.race_seconds`. An
**announcement** is time-sensitive clinic news; a **post** is evergreen
educational content (the Learn tab). A **meeting slot** is a time the coach has
opened for a one-on-one; a family claims one through `book_meeting_slot()`,
which locks the row so two families cannot take the same time, and moves it with
`move_meeting_booking()`, which takes the new time and frees the old one together.
A family that finds no time that works asks for one with `request_meeting_time()`;
only staff and that family see a **meeting request**, so it is not user-generated
content. Booking, moving, cancelling and asking alert the coach, and families get a
confirmation and an hour-before reminder; these go out from the database through
`push_send()`, which is revoked from the app.

A **reminder** is a quick push a coach sends from the bottom of the Coach tab —
not an announcement, so nothing shows in the app. `send_reminder()` sends it to
a group (with runners, parents, or both) or to runners picked by name, who
always take their parents with them, so no coach messages a single minor
alone. Staff alone can read the `coach_reminders` record of what went out.
