# Year One: notes for Claude

Year One is a recovery app owned by the person in recovery, built to reach one year of continuous sobriety. Read `README.md` and `docs/` before making product changes.

## Current state
- `prototype/index.html`: a single-file clickable prototype. It is self-contained HTML, CSS and JS, with no build step. It is published as a private claude.ai artifact (slug `bcdc4288-14a0-48f6-b58d-bb57e1309be0`). After changing the prototype, republish that artifact from this file.
- `mobile/`: the production app, "Year One: Addiction Recovery" (Expo SDK 58 + Supabase). See `mobile/README.md`. Product rules live in `mobile/src/domain/` with tests; run `npm test`, `npm run typecheck` and `npm run build:web` in `mobile/` before pushing.
- The public site will be yearoneapp.com. The family recorder page is served at `/r/`.

## Product rules (don't break these without asking)
- **The person in recovery owns the app and their data.** Family and coaches see only what the Contract allows.
- **Rewards are never money or exchangeable for money**, and are never funded by treatment programs. See `docs/reward-center.md`.
- **A return to use never takes away what was earned:** bricks, opened letters, earned ladder rungs or notes sent. The continuous day count resets honestly.
- **Contract:** stricter terms take effect immediately; looser terms wait 72 hours and notify the witness.
- **No shame mechanics:** no public leaderboards and no comparing streaks.
- **Crisis help always shows 911 and 988**, and is never gated. Verify every crisis number before release.
- **Early warning signals are analysed on the device.**
- **Medication taken as prescribed counts as recovery.**
- **Pass it on signatures:** first name, state (or country outside the US) and days sober when written. Never a last name, photo or city, and never the date written. States with fewer than about 50 members show as "USA". Each part is the writer's choice.
- **Testing must be verified or left out.** Observed collection plus lab confirmation, through a lab partner. Self-reported results never count as tests, and nothing self-reported is called a test.
- **Year One Plus never gates safety or honesty.** Support, Not Alone, 988/911, check-ins, reporting a return to use, the plan, messages from people and programs, and everything earned stay free; losing Plus never removes anything; no upgrade prompts in hard moments. See `docs/plus.md`.
- **Testing is a premium feature marked "Coming soon"** and is not central. The core reward loop runs on kept days (a sober check-in plus today's plan). Don't name a testing vendor in the app or the repo until a deal exists.

## Language about returning to use (founder's rule: never break it)
- **Relapse is part of addiction, not part of recovery.** No copy, message or doc may suggest that relapse is a normal or expected part of recovery. That includes "everyone has setbacks", "most people who make it had slips", or "relapse is part of the journey".
- **Frame it this way instead:** using is the addiction; telling the truth and coming back is recovery.
- **Say "return to use" or "I used".** Don't say "slip", which minimizes.
- **Say "obsessive thoughts about returning to use", not "cravings".** In tight labels, "obsessive thoughts about using" or "obsessive thoughts" is fine. The 15-minute routine is called "Not Alone" (it used to be "Ride it out", which sounded lonely; don't use that name).
- **Lead with hope and success.** The first screen shows progress and today's wins. Support for obsessive thoughts and reporting use are always one tap away (the Support button) but never lead the screen.

## Notifications
- **Discreet by default:** lock-screen text never mentions recovery, sobriety or substances.
- **Limits:** quiet hours, and at most 4 a day plus dose times the person set.
- **Tone:** no guilt, no "you missed", no streak threats.
- **Return to use:** no nudges on a day the person reported a return to use.

## Writing
Warm, plain and specific. No guilt language in messages from family. Postcard library messages (`LIB` in the prototype) praise specific behaviour, make no unverifiable claims, and are written by the Year One team. Never present them as written by a real person.
