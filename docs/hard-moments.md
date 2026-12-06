# Hard moments: tools added in version 1.1

Everything here sits inside Ride it out and the Support button. Nothing leads the home screen.

## Proof that it passes
Ride it out asks "How strong is it right now?" (0 to 10) at the start and again when the person taps Still here.
Both are optional. After two rated times, the top of Ride it out shows their own record, for example:
"Every one of the last 6 times, it eased: on average from 8 to 3 out of 10." If it didn't ease, the line says they
stayed with it and are still here, never anything that sounds like failure. Ratings live in the person's saved
state (`rides`), like the rest of their year. Logic: `mobile/src/domain/moment.ts`.

## What my experience shows me
Two lists the person writes on a clear day, in their own words: what using has cost them, and what staying sober has
given them, with starter prompts. Ride it out shows a few lines from each, turning through the list. The full page also
shows "What your record shows", built only from their own data: days in this stretch, check-ins, meetings, times
ridden out, milestones, messages from their people, real talks with their Seven.

## Text my whole Seven
One group text to everyone in the Seven who has a phone number, with a few starter messages. It opens the phone's
messages app ready to send; nothing goes out until the person presses send. Native: `expo-sms`; web: an `sms:` link.

## The Seven at onboarding, and location sharing
Onboarding has a "Your Seven" step: add people (name, relationship, phone) and, for each, "I share my location with
them". Location sharing itself happens in Find My or Google Maps, with instructions (and "Open Find My" on an
iPhone). Year One never sees or stores anyone's location; it only records the person's own yes or no, so the Seven
tab can show who can see them and nudge about the rest.

## Find an online meeting that starts soon
Ride it out asks "Would you like me to find you an online meeting that starts soon?" With a yes, it looks in the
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
