# Year One: notes for Claude

Year One is a recovery app owned by the person in recovery, built to reach one year of continuous sobriety. Read `README.md` and `docs/` before making product changes.

## Current state
- `prototype/index.html`: a single-file clickable prototype. It is self-contained HTML, CSS and JS, with no build step. It is published as a private claude.ai artifact (slug `bcdc4288-14a0-48f6-b58d-bb57e1309be0`). After changing the prototype, republish that artifact from this file.
- There is no production app yet. The planned stack is Expo (React Native) and Supabase, matching Family Bridge v2 (`MattBrown0406/FamilyBridge`) and Sober Helpline (`MattBrown0406/SoberHelplineApp`).

## Product rules (don't break these without asking)
- **The person in recovery owns the app and their data.** Family and coaches see only what the Contract allows.
- **Rewards are never money or exchangeable for money**, and are never funded by treatment programs. See `docs/reward-center.md`.
- **A lapse never takes away what was earned:** bricks, opened letters, earned ladder rungs or notes sent. The continuous day count resets honestly.
- **Contract:** stricter terms take effect immediately; looser terms wait 72 hours and notify the witness.
- **No shame mechanics:** no public leaderboards and no comparing streaks.
- **Crisis help always shows 911 and 988**, and is never gated. Verify every crisis number before release.
- **Early warning signals are analysed on the device.**
- **Medication taken as prescribed counts as recovery.**

## Writing
Warm, plain and specific. No guilt language in messages from family.
