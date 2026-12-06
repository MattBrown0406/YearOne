# The plan builder, aftercare, recovery capital and sleep

## Plan builder (Plan tab, and on Today while a lot is missing in the first 90 days)
Needs come from days since the sober date, not the day the person started Year One (`src/domain/needs.ts`):
- **Landing** (days 1–14), **Build** (15–90), **Prove** (91–180), **Own** (181–365).
- Meetings a week: 7 early on for twelve-step paths, 5 for others; then 4/3, then 3/2.
- Every stage: three people to call, a sponsor/mentor/coach, a home group, the Contract, warning signs, hard
  dates, the monthly recovery capital check, naloxone. Aftercare every week through day 90, then a regular check-in.
  Medication if they take it. A weekly commitment from day 15.
- Near discharge from a joined program: the first aftercare appointment within 7 days of leaving treatment.
- "Not for me" skips a need for the current stage only.
- A joined program's suggestions appear at the top, each added through the normal form, prefilled.

## Appointments (`src/sheets/Aftercare.tsx`, `occursOn` in `src/domain/plan.ts`)
Once, weekly, twice a week, every other week or monthly (the last day in shorter months). Answers: 1 went, 2 moved
or cancelled (handled for the day, not attendance), 0 didn't go. Unanswered ones from the last two days show on
Today as "Did you make it?". A missed one offers a text to the Contract's warning-sign contact (or the call person).

## Recovery capital (`src/domain/capital.ts`)
The BARC-10, monthly (first one any time; not on a return-to-use day). Shown as a house: people and purpose (roof),
handling life (walls), home and health (foundation). Up to three missions for answers of 3 or under. Only the total
is ever shared, and only with a joined program on consent version 2. Confirm the BARC-10's terms of use before launch.

## Sleep (`src/lib/health.ts`, `src/domain/sleep.ts`)
iPhone only, off until connected. Reads sleep stages from Apple Health (never writes), merges overlapping records,
and keeps nightly totals in the phone's own storage only (not the synced record). A warning sign when two of the
last three nights are under 6 hours or 90+ minutes under the person's usual, or over 11 hours. Shown in the weekly
review. App Store privacy: nothing leaves the device, so it isn't "collected" in Apple's sense; the HealthKit
entitlement and usage text are set by the `@kingstinct/react-native-healthkit` plugin in `app.json` (read only,
no background delivery).
