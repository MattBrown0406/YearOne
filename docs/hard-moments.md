# Hard moments: tools added in version 1.1

Everything here sits inside Not Alone and the Support button. Nothing leads the home screen.

## Proof that it passes
Not Alone asks "How strong is it right now?" (0 to 10) at the start and again when the person taps Still here.
Both are optional. After two rated times, the top of Not Alone shows their own record, for example:
"Every one of the last 6 times, it eased: on average from 8 to 3 out of 10." If it didn't ease, the line says they
stayed with it and are still here, never anything that sounds like failure. Ratings live in the person's saved
state (`rides`), like the rest of their year. Logic: `mobile/src/domain/moment.ts`.

## What my experience shows me
Two lists the person writes on a clear day, in their own words: what using has cost them, and what staying sober has
given them, with starter prompts. Not Alone shows a few lines from each, turning through the list. The full page also
shows "What your record shows", built only from their own data: days in this stretch, check-ins, meetings, times
times through Not Alone, milestones, messages from their people, real talks with their Seven.

## Text my whole Seven
One group text to everyone in the Seven who has a phone number, with a few starter messages. It opens the phone's
messages app ready to send; nothing goes out until the person presses send. Native: `expo-sms`; web: an `sms:` link.

## The Seven at onboarding, and location sharing
Onboarding has a "Your Seven" step: add people (name, relationship, phone) and, for each, "I share my location with
them". Location sharing itself happens in Find My or Google Maps, with instructions (and "Open Find My" on an
iPhone). Year One never sees or stores anyone's location; it only records the person's own yes or no, so the Seven
tab can show who can see them and nudge about the rest.

## Find an online meeting that starts soon
Not Alone asks "Would you like me to find you an online meeting that starts soon?" With a yes, it looks in the
person's fellowship (asked once, then remembered) for meetings starting in the next 30 minutes. If there are none, it
asks "Would you be open to trying another fellowship?"
- **NA:** live times from Virtual NA's public BMLT server, through the `meetings-soon` edge function, which works out
  each meeting's time zone. Tested live.
- **AA:** live times from the Online Intergroup of A.A.'s directory (Code4Recovery central query). It refuses
  connections from cloud servers, so the phone asks it directly. **Not yet confirmed from a real phone**: check on
  TestFlight. If it doesn't answer (and always in the web app), the app opens aa-intergroup.org/meetings/, which shows
  meetings starting in the next hour.
- **CA, SMART Recovery, Recovery Dharma, LifeRing, Celebrate Recovery, Women for Sobriety:** no machine-readable
  list exists, so the app says so and opens their official online meeting list.
Year One is not affiliated with any fellowship.

## Breathe with me
One minute: in for 4, out for 6, six breaths, with an expanding circle, a countdown and, on phones, gentle taps
(`expo-haptics`) so it works with eyes closed. Respects Reduce Motion. An iPhone app can't start the Apple Watch
Mindfulness app, so the sheet tells watch owners where to find it (Mindfulness, then Breathe).

## Needs a new build
`expo-sms` and `expo-haptics` are native modules: these features reach iPhones in the next EAS build.

# Staying ahead of it: added in version 1.2

## Personal warning signs
On the Plan tab ("Staying ahead of it"), the person picks the signs that have come before using for them.
- **Year One can notice these** from their own records, on the phone only: no call with anyone in the Seven for 5
  days; no meeting in 7 days; plan under 60% and lower than last week (from day 4 of the plan week); no check-in on
  2 of the last 3 days; Not Alone opened late at night or 3+ times in 3 days; 2+ doses not ticked off in 3 days.
  New members get a few days before anything is watched.
- **Only they can notice these** (isolating, "just once" thinking, sleep, resentment, old places, secrets, stress,
  running on empty): checked in the weekly review, or any time from Support.
- When **two or more** of their own signs show together, Today shows a gentle card: what was seen, one small step
  (call the next person in the Seven, Not Alone, weekly review), and "I'm OK, thanks", which quiets it for 3 days.
  Never on a return-to-use day.
- **Contract term:** "When my warning signs stack up, I let ___ know." The card then offers one tap to text that
  person a prepared message (opens Messages; nothing is sent automatically). Choosing someone takes effect now;
  going back to "only me" waits 72 hours.
Logic: `mobile/src/domain/weekly.ts`.

## Weekly review
Due Sunday (or Monday, if Sunday got away), with a Sunday reminder an hour before the evening one (discreet text).
It shows the week in numbers (days kept, check-ins, plan score, meetings, people in the Seven talked with, doses or
times through Not Alone), then asks for one win, one hard moment, the self-noticed warning signs, anything hard coming up
(with an optional date that goes onto their hard dates), and one thing to do differently. "Adjust my plan" goes to
the Plan tab. Also on the Plan tab any time.

## Weekly summary (Contract term)
"Each week, I send a summary to ___", with the fields the person chooses: days kept, check-ins, meetings, plan
score, medication taken, people talked with. Never notes, letters or anything written. After the weekly review the
app offers to text it (prepared in Messages). Sharing more takes effect now; sharing less, or changing who, waits 72
hours, like every loosening of the Contract. People named in the Contract can't be removed from the Seven until the
Contract changes.

## Medication refills
Reminders 5 days and 2 days before each refill date (discreet: "time to call the pharmacy"; full text names the
medication). Today shows a refill card from 5 days out, and "I picked it up" asks how many days the new supply
lasts.

## Are you safe right now?
Not Alone asks first when it's opened after 10 pm or before 5 am, or a second time in a day. "No" shows Call 988,
Text 988, the person they call in their Contract, and 911. The steps below are never blocked.

## Naloxone
Onboarding asks everyone "Do you have naloxone (Narcan) at home?" (fentanyl is in much of the supply, including
pills and stimulants). "No" or "Not sure" explains it's sold without a prescription and links NEXT Distro for free
naloxone. Support shows a naloxone card until they say they have it; the answer can be changed in Profile.
