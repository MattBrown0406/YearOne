# Treatment centers: co-branding and outcomes reports

Treatment centers can offer Year One to their alumni, see anonymous outcomes for their program, and have the app
show their own logo and colors to the alumni who join.

## Onboarding a center (you, as admin)
Admin portal → Overview → "Treatment centers" (or yearoneapp.com/app/centers). For each center:
1. **Name, short name and two colors** (main and accent, as hex like `#0b5394`). The live preview shows how the
   Today screen and buttons will look. Colors are adjusted automatically where needed so text stays readable.
2. **Logo:** a square PNG, JPEG or WebP under 1 MB, uploaded from the web admin. Replacing it removes the old file.
3. **Programs** (Residential, Intensive outpatient, …), each with its own **enrollment code** (8 characters).
   Codes can be turned off and new ones made at any time.
4. **Staff:** add each person's work email. A new account gets a temporary password, shown once, to pass on
   privately. Staff sign in at yearoneapp.com/app/partners and change it there.
5. **Delete** (type the name to confirm) removes the center, its logo, codes, staff access and every shared
   summary. Members' own Year One accounts are untouched. To pause instead, untick Active.

## What alumni see
- Join from Profile ("Join with a code"), or enter the code during onboarding. The consent screen lists exactly
  what's shared and what never is, and they must tick to agree. They give their discharge date (or expected date).
- Once joined, the Today header shows the center's logo and "<Center> alumni", and the app's buttons, active tab
  and small headings use the center's colors. Everything else stays Year One. The home-screen icon and name stay
  "Year One" (one app for everyone, and discreet).
- Profile shows the program, "What my center sees" (their own last 30 shared days, in plain numbers), and
  "Leave the program", which deletes everything that was shared.

## What's shared, and how
Only while enrolled, from the discharge date (and not before the person started using Year One), the phone sends
one summary per day: checked in sober, return to use reported, day kept, meetings, plan items due and done,
medication doses due and ticked off, Not Alone uses with average before and after ratings, and the size of the
Seven. Days are numbered from discharge, not calendar dates. Never names, email, notes, letters, journal,
"What my experience shows me", reviews, the Seven's names or numbers, Pass it on notes or location.
Code: `mobile/src/domain/org.ts` (the summary), `mobile/src/lib/org.tsx` (sending it; all days after joining, then
the last two weeks at most every half hour).

## The report (partner portal)
`org_report` in `supabase/migrations/20261206120000_treatment_centers.sql` (updated in 20261206130000):
- **Who counts:** everyone enrolled whose discharge falls in the chosen window, for each milestone they were
  enrolled by. People who stop using the app count as **lost to follow-up**; they are never dropped.
- **At 30, 60 and 90 days, 6, 9 months and 1 year:** still checking in (a sober check-in in the week before),
  self-reported continuous sobriety (still checking in, no return to use reported since discharge), reported a
  return to use, lost to follow-up.
- **Coming back:** of those who reported a return to use, the share checking in sober again within 7 days.
- **Recovery activity:** check-ins and meetings per week, days kept, plan done, medication doses taken, 3+ people
  in their Seven, Not Alone uses per month, obsessive-thought strength before and after.
- **Privacy floor:** any figure resting on fewer than 11 people is withheld by the database itself.
- Filters by program and discharge window; CSV download and print/save as PDF; enrollment codes listed for staff.
- Sobriety is labeled self-reported. Verified testing, when it launches, can be reported separately.

## Before the first real center
- Attorney review: likely a Qualified Service Organization Agreement (42 CFR Part 2) with each program, the
  consent wording, data retention, and state law. A BAA only if identified outreach is ever added.
- App Store Connect privacy answers: Health and Usage data are now shared, in aggregate, with the member's chosen
  program. Update "Data used to track you / shared with third parties" accordingly.

## Anonymity, encouragement and the alumni community (added Dec 6)

**Anonymity is each alum's choice.** Everyone starts anonymous (only in the totals). In Profile, an alum can choose
"Let my program see me by name"; staff then see their first name and the same daily numbers, their RSVPs and group
memberships, and can message them one to one. Going back to anonymous takes effect at once: staff lose the name, the
conversation and one-to-one sending; the alum keeps their copy. Enforced in the database (`org_people`, `org_hub`,
`org_thread`, `org_send`, `org_reply`).

**Encouragement (managers):** a message of support (arrives as a postcard on a day they keep), a milestone letter
(opens at 30, 60, 90 days, 6, 9 months or 1 year), or a message for hard moments (waits in Support). To all alumni,
one program, or one alum who shares their name. Signed with whatever the coordinator writes (for example "Dana at
Harbor Light"). These reach the alum even if they turned off postcards from their own people. At most 50 a day per
center. Leaving the program stops messages that haven't arrived yet.

**Alumni community (managers write, viewers read):**
- **Updates:** posts to all alumni, a program, or a regional group; shown at once on the alum's community page.
- **Events:** name, date and time, place and/or online link, details; alumni RSVP Going, Maybe or Can't make it.
  Staff see counts, plus names only for alumni who share them. Events can be cancelled and restored.
- **Regional groups:** e.g. "Phoenix area alumni" (area "Phoenix, AZ"). Alumni join the ones near them; the app
  suggests groups matching the state in their profile. Updates and events can be aimed at one group.
- **Messages:** private one-to-one conversations with alumni who share their name; staff see who's waiting for a reply.
- Alumni never see each other: no member lists and no member-to-member messages.

Alumni reach it from the center's name on Today (with an unread badge), a Today card when there's news (an event in
the next week, a new update, or a reply), and Profile → "Alumni community". Staff use the partner portal.
Staff roles: "Can view reports" (read-only) and "Manager" (also sends encouragement, posts, runs events and groups,
and replies to messages).

**Push notifications** (`supabase/functions/alumni-push`): posting an update, creating an event or replying in the
partner portal notifies the alumni it's for, once per item. Each person's settings apply: notifications on, the
"Alumni community" switch in Reminders, quiet hours in their time zone, and discreet text by default ("Something new
is waiting for you." / "You have a new message."). With discreet off: "Harbor Light alumni: <title>" or "New message
from <sender>". At most one update or event notification a day per person and none on a day they reported a return
to use; replies still come through (up to three a day). Tapping opens the alumni community on the right tab. Only a
center's managers (or a Year One admin) can trigger it. Devices that uninstalled the app are forgotten automatically.
Push on iPhones needs a valid Apple push key on the Expo project (see below).

Not built yet: calendar export for events, voice messages from staff.

## Aftercare, recovery capital, response rates and outreach (added Dec 7)

**Consent version 2.** The consent text now also covers treatment appointments kept and a monthly recovery capital
total. People who joined under version 1 see a card in Profile asking them to agree; until they do, the database
stores zeros for appointments and no recovery capital for them (`save_member_days`, `save_member_barc`).

**Plan suggestions (managers, partner portal → "Plan suggestions for alumni").** Aftercare appointments (type,
how often, day, time, where), a home group, a meetings-a-week goal, or a commitment, for all programs or one.
Alumni see them in the app's plan builder, next to what their stage of recovery needs (worked out from their sober
date, not the day they joined the app), and add the ones that fit, adjusting day and time. The builder opens right
after joining, so staff can build the plan with the person at discharge, on the person's phone. Centers where
phones aren't allowed do the same at discharge or later; the needs follow the sober date either way.

**Appointments.** Alumni schedule therapy, counseling, IOP, PHP, psychiatry, a medication clinic, case management,
a peer coach, a doctor, probation or parole, court or anything else: once, weekly, twice a week, every other week or
monthly. Each shows on Today and in the Plan tab's calendar, and afterwards asks "Did you go?" (I went / moved or
cancelled / I didn't go). A missed one can be texted to the person's Contract contact, is a warning sign the person
can choose, and can be part of the weekly summary. Only treatment types count toward the program's numbers;
probation, court, a general doctor and "Other" never leave the phone.

**Report additions** (`org_report`; every figure still needs 11 or more people):
- Aftercare follow-through, for members on consent version 2: an aftercare appointment kept within 7 days of
  discharge (members enrolled by discharge day), within 30 days (enrolled within 7 days), 2 or more kept in the first
  30 days, and the share of scheduled aftercare kept in the first 90 days (moved or cancelled ones left out). The 7-
  and 30-day windows match HEDIS FUI; present them as Year One self-reported measures, not HEDIS results.
- Medication continuity: of members with medication doses in the first 14 days after discharge (enrolled by day 14,
  at least 180 days out), the share still ticking off 80% or more of doses in days 151–180. Modeled on HEDIS POD's
  180-day idea; self-reported.
- Recovery capital (BARC-10 totals, 10–60): the starting score (each person's first check up to day 30, including
  during treatment), then 90 days (±15), 6 months (±30) and 1 year (±30): people, average, share at 47 or higher,
  average change for the same people, and the share who improved.
- Who the numbers represent: staff enter discharges per program per month (portal → "Discharges"), and the report
  shows the share who enrolled, by month and overall. When alumni enrolled: before or on discharge day, within 30
  days, 31–90 days, later.
- The CSV includes all of it.

**Reach my program.** Support shows "Reach <center>" under 988 and 911 for anyone enrolled: the center's alumni
support line (managers set the phone and hours in the portal) for everyone, and, for alumni who share their name,
a message marked "Asked for support soon". It goes to the top of the portal's Messages with that label, and the
`reach-program` function sends managers who have the Year One app a notification ("An alum asked to hear from your
team"), respecting their quiet hours. The member is told it isn't watched around the clock.

**Outreach alerts (opt-in).** An alum who shares their name can turn on "Let your program reach out if you go
quiet". Staff then see them under "Reach out" at the top of the portal when they haven't checked in for 7 days
or reported a return to use in the last 7 days, and managers mark each one handled with an optional note
(`org_alerts`, `org_alert_ack`). Going anonymous turns it off; leaving deletes the notes. Wording on both sides says
it's checked during business hours and isn't an emergency service. **Have counsel review this before a center uses
it:** it creates an expectation of follow-up, so the center's policy for responding should be written down.

## Life outcomes, monthly email, event check-in (added Dec 8)
- **Consent version 3** adds monthly life outcomes: housing (own or family, sober living, temporary, none, in a
  facility), work or school, and in the last 30 days an ER or hospital visit, legal trouble, or a detox, residential or
  inpatient stay. Each can be "Prefer not to say". Asked right after the recovery capital check (or as a Today card when
  only these are due). Only in group totals (`member_life`), never in `org_people`, even for named alumni. Report:
  at the start, 90 days, 6 months and 1 year, each percentage of those who answered that question.
- **Monthly report email:** on the 1st (13:17 UTC, `pg_cron` job `monthly-center-reports` → `monthly-report`), each
  active center's report is built (totals only), saved to its archive in the portal, and emailed to the recipients
  managers add (up to 20). Email needs `RESEND_API_KEY` and `REPORT_FROM` set as Supabase function secrets, and the
  sending domain verified with the email service; until then reports are saved but not sent. Portal: preview, past
  reports, recipients.
- **Event check-in:** managers show an event's QR code (portal → Alumni community → Events → Check-in code). It opens
  `yearoneapp.com/c/?e=CODE`, which opens the app (`yearone://checkin`) or the web app. Open from 3 hours before the
  start to 8 hours after; only that center's alumni. Staff see counts, and names for alumni who share theirs. It counts
  as time in person on the alum's plan. Leaving the program deletes check-ins.
