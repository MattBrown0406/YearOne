# Year One: Addiction Recovery

A recovery app **owned by the person in recovery**, built around one goal: reaching one year of continuous sobriety.

Year One is the third product alongside Sober Helpline and Family Bridge, and it is deliberately different from both:

| | Sober Helpline | Family Bridge | **Year One** |
|---|---|---|---|
| Who it serves | Families in crisis | Families and their professionals | **The person in recovery** |
| Who holds the frame | The family | The family | **The person**, through a Contract they write |
| What it measures | Education and engagement | Accountability and alignment | **Kept days, a kept plan, and recovery capital** |

## Status

**First build of the app.** Not yet released to the app stores. The site will be yearoneapp.com.

- `mobile/` is the app for iOS, Android and the web (Expo + Supabase). See `mobile/README.md`.
- `supabase/` holds the database migrations and server functions. `recorder/` is the page family members use to
  send messages without an account.
- `prototype/index.html` is the original single-file, clickable prototype, with sample data.
- `website/` is yearoneapp.com: home, privacy, terms and support pages, plus the recorder at `/r/` and the web app at `/app/`. It deploys to Vercel from `vercel.json`.
- `store/` holds the App Store listing (`store/app-store-listing.md`) and screenshots. `brand/` holds the app icon and icon concepts.
- `docs/` holds the product design, backend notes, admin and moderation guides, and bug audits.

## The idea in one paragraph

Physicians and pilots in monitored recovery programs have some of the best long-term outcomes in addiction medicine. That isn't because they are special. For years they have structure, random testing, a case manager, real consequences and real rewards. Most people leave 30 days of treatment with a discharge packet. Year One gives anyone a voluntary, self-authored version of that structure for 365 days. Its rewards are verified sober days paid out in voices, sealed letters, restored freedoms and meaning, never money.

## What's in the prototype

- **Today:** the day count and progress toward one year, the level (1 to 10), today's plan as a checklist, a daily check-in (a check-in plus a finished plan makes a kept day), and the Proof Wall of 365 bricks.
- **Rewards:**
  - **Postcards:** each kept day brings a postcard. It comes from the person's own people, from people further along in recovery, or from a library of 148 messages picked to fit their profile, so someone with no support system still gets real encouragement.
  - **Milestones:** 30, 60 and 90 days, then 6, 9 and 12 months, each with a fireworks celebration (shown without fireworks when the phone's reduced-motion setting is on). The milestone's brick on the Proof Wall turns bronze, silver, gold, platinum, emerald or diamond, and keeps that color for good.
  - **Sealed letters** open at days 30, 60, 90, 180, 270 and 365 of the current sober run. People also write their own: sealed until a milestone, or saved "for a hard day" and opened from Support or the craving routine.
  - **The Trust Ladder:** freedoms the person negotiated with family.
  - **Pass it on:** notes sent to people in their first week.
- **The Seven:** seven people to call, with an alert when contact goes quiet, plus **Messages from your people**: invite anyone by private link to send encouragement, milestone letters or messages for hard moments, voice or written, with no account needed.
- **Year:** the four phases of the year, plus "known storms" (hard dates) with plans written in advance.
- **Plan:** a recovery plan the person builds and is scored on every week. It covers meetings (with a home group), therapy and treatment, medication (with adherence and refill warnings), service and connection commitments, and an in-person goal. A week counts as kept at 80% or more. The **Service Board** offers real-world commitments: home group service, carrying the message, volunteering, and ways to get out and connect.
- **Verified testing:** a premium feature marked "Coming soon". It will be observed, lab-backed testing through a lab partner. The demo panel can preview it. Nothing self-reported ever counts as a test.
- **Contract** (inside Plan): stricter terms take effect immediately; looser terms wait 72 hours and the witness is told.
- **Ride it out:** a 15-minute guided routine for obsessive thoughts about returning to use. It includes the person's own letter for a hard day and messages their people left for moments like this.
- **Support:** a Support button at the top of Today and a support card at the bottom. They cover help with obsessive thoughts about returning to use, messages from the person's people for hard moments, 988 and 911, and an honest way to report a return to use: safety first, call your person at your first sober moment (never under the influence, while 911 and 988 never wait), step up care, then an honest date reset. Nothing already earned is taken.
- **Profile:** recovery path (12-step, Celebrate Recovery, Recovery Dharma or Refuge Recovery, SMART Recovery, LifeRing, Women for Sobriety, Wellbriety, faith-based, or still figuring it out), medication, what matters to the person, a child's or pet's name, their own reason, and how they like to be encouraged. All of it shapes their postcards.

**Sample content:** Jordan, their people, the messages, letters and dates.

**Simulated:** test results, which come from demo buttons, and voice notes, which are shown as transcripts.

## Docs

- [`docs/product-design.md`](docs/product-design.md) covers the whole product: thesis, year map, core mechanics, return-to-use protocol, human layer, links to the other products, MVP scope and risks.
- [`docs/reward-center.md`](docs/reward-center.md) covers the non-money reward system: the mechanics, level rules, odds, guardrails and how to measure it.

## Planned stack

Expo (React Native) and Supabase, matching Family Bridge v2 and Sober Helpline. Several recovery-member screens can be adapted from Family Bridge v2: daily check-in, medications, meeting logs and finder, drug tests, and the crisis check. Year One stays a separate app and brand, and its data is owned by the person.
