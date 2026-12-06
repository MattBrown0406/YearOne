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
medication doses due and ticked off, Ride it out uses with average before and after ratings, and the size of the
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
  in their Seven, Ride it out uses per month, obsessive-thought strength before and after.
- **Privacy floor:** any figure resting on fewer than 11 people is withheld by the database itself.
- Filters by program and discharge window; CSV download and print/save as PDF; enrollment codes listed for staff.
- Sobriety is labeled self-reported. Verified testing, when it launches, can be reported separately.

## Before the first real center
- Attorney review: likely a Qualified Service Organization Agreement (42 CFR Part 2) with each program, the
  consent wording, data retention, and state law. A BAA only if identified outreach is ever added.
- App Store Connect privacy answers: Health and Usage data are now shared, in aggregate, with the member's chosen
  program. Update "Data used to track you / shared with third parties" accordingly.
