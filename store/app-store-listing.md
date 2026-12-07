# App Store listing: Year One: Addiction Recovery

Everything App Store Connect asks for, ready to paste. Character limits were checked by script.
Screenshots are in `store/screenshots/` (iPhone 6.9-inch display, 1290 × 2796). The app icon is `brand/icon-1024.png`: the brick arch with the gold keystone, cropped from `brand/logo-full.png`.

## 1. Create the app record (in your account)
App Store Connect → Apps → **+** → New App:

| Field | Value |
|---|---|
| Platforms | iOS |
| Name | `Year One: Addiction Recovery` |
| Primary language | English (U.S.) |
| Bundle ID | `com.yearone.recovery` (register it first under Certificates, Identifiers & Profiles → Identifiers, or let EAS register it on the first build) |
| SKU | `yearone-ios-001` |
| User access | Full access |

If you create it here first, EAS finds it by the bundle ID on the first upload. If you don't, EAS offers to create it for you during that upload.
Put your Team ID (from developer.apple.com → Membership) in `appleTeamId`.

## 2. App Information
| Field | Value |
|---|---|
| Subtitle | `Build your first sober year` |
| Category | Primary: **Health & Fitness**. Secondary: **Lifestyle** |
| Content rights | **Yes**, it contains, shows or accesses third-party content (Apple then asks you to confirm you have the rights to use it; check the directories' terms before you confirm): the online meeting finder shows meeting names, times and links from the public AA (Online Intergroup of A.A., via Code4Recovery) and NA (Virtual NA) directories and links to other fellowships' official meeting lists; Pass it on notes are written by members |
| Age rating | See section 6 |
| Privacy Policy URL | `https://yearoneapp.com/privacy/` |

## 3. Version 1.0: Product page
**Promotional text** (152/170)
```
One brick a day toward a year of continuous sobriety. Keep your plan, hear from your people, and get support in one tap when obsessive thoughts show up.
```

**Description** (3010/4000)
```
Year One is a recovery app owned by the person in recovery, built around one goal: a year of continuous sobriety, one honest day at a time.

ONE BRICK A DAY
Check in sober and lay a brick on your Proof Wall, built from the ground up toward day 365. Milestones at 30, 60 and 90 days, then 6, 9 and 12 months, turn their bricks bronze, silver, gold and beyond, with a celebration when you get there.

A PLAN YOU CAN KEEP
Build your plan for where you are, based on your sober date: meetings and your home group, aftercare appointments (therapy, IOP, a prescriber, probation) with a calendar and "Did you go?", medication doses and refills, and service commitments that get you out and around people. Each week is measured, and a week counts as kept at 80%. Medication taken as prescribed counts as recovery. A monthly recovery capital check shows what's holding your recovery up and what to build next.

REWARDS THAT ARE NEVER MONEY
Keep the day and a postcard arrives. It might be a voice note or letter from your people, a note passed on by someone further along in recovery, or a message written by the Year One team for exactly where you are. Your level rises with kept days, and rare postcards get more likely.

YOUR PEOPLE, NO ACCOUNT NEEDED
Invite family and friends with a private link. They can record or write encouragement, a sealed letter for one of your milestones, or a message for hard moments. They don't need the app.

SUPPORT, ONE TAP AWAY
When obsessive thoughts about returning to use show up, Not Alone walks you through fifteen minutes. You get your own letter for a hard day, a message from your people, a call to someone in your Seven, and simple steps that help. Write it out to yourself, to someone you trust, or to someone in their first week.

IF YOU USE
Using is the addiction. Telling the truth is recovery. Year One helps you get safe, call your person at your first sober moment, and step up care. Your day count resets honestly, and everything you built stays yours: bricks, letters, medals and notes. Your new wall marks the day one past your last stretch, so you can see yourself go farther.

YOUR SEVEN AND YOUR CONTRACT
Keep seven people you'll call, and practise on good days. On a clear day, write a Contract: who you'll call if you use and how you'll step up care. Adding a commitment takes effect now. Loosening one waits 72 hours.

SLEEP, WITH APPLE HEALTH (OPTIONAL)
If you choose, Year One reads your sleep from Apple Health (from an Apple Watch, your iPhone or a sleep app) and lets you know when it changes from your usual, a common early warning sign. It stays on your phone and is never shared.

PRIVATE BY DEFAULT
Lock-screen reminders never mention recovery. There are at most four a day plus your dose times, quiet hours, and no guilt or streak threats. No ads, no data sold, no tracking. Download or delete your data at any time.

Year One is a support tool, not medical care or an emergency service. In a crisis, call or text 988. In an emergency, call 911.
```

**Keywords** (94/100; words already in the name and subtitle are left out because Apple indexes those too)
```
sobriety,clean,day counter,12 step,opioid,alcohol,quit drinking,drugs,meetings,sponsor,support
```

| Field | Value |
|---|---|
| Support URL | `https://yearoneapp.com/support/` |
| Marketing URL | `https://yearoneapp.com/` |
| Version | 1.0.0 |
| Copyright | `2026 <your company's legal name>` |

**Screenshots (iPhone 6.9-inch display)**, in this order:
1. `iphone-6.9-1-today.png`: One brick a day.
2. `iphone-6.9-2-wall.png`: Watch your wall rise.
3. `iphone-6.9-3-postcard.png`: Hear from your people.
4. `iphone-6.9-4-ride.png`: Not Alone.
5. `iphone-6.9-5-plan.png`: A plan you can keep.
6. `iphone-6.9-6-seven.png`: Stay connected.

The app runs on iPhone only (`supportsTablet: false`), so no iPad screenshots are needed.

## 4. App Review Information
- **Sign-in required:** yes. Use the demo account. It was given to you privately and is not in this repo. It belongs to "Jordan", 42 days sober, with sample messages from family.
- **Contact:** your name, phone and email.
- **Notes for the reviewer** (paste):
```
Year One helps people in recovery from addiction reach one year of continuous sobriety. Sign in with the demo account provided.

What to try: Today shows days sober, today's plan and the Proof Wall. Tap the circle with the initial for the profile, settings, data download and account deletion (Profile > Delete my account). Support (top right of Today) opens crisis resources (988, 911), the 15-minute "Not Alone" routine, and the flow for reporting a return to use.

Messages from family: the person invites family through a private web link (Seven tab > Invite someone). Family members record or write a message on yearoneapp.com/r/ without an account. Only the invited person can see it.

User-generated content ("Pass it on" notes between members): notes with links, phone numbers, emails or usernames are refused automatically, risky notes are flagged, and every note is held until a human moderator approves it. Every note shown has "Report this note" and an option to block the writer, and a single report hides the note until an admin reviews it. Members accept the Community Standards at sign-up (yearoneapp.com/community-standards/). Terms: yearoneapp.com/terms/

Not Alone (Support) can find an online meeting starting soon: NA times come from Virtual NA's public directory through our server, AA times from the Online Intergroup of A.A.'s public directory, and other fellowships open their official meeting lists. Year One isn't affiliated with any fellowship and never asks for location. "Text my whole Seven", the warning-signs text and the weekly summary open Messages with a prepared message; nothing is sent until the user presses send.

Apple Health (iPhone): Plan > Sleep and Apple Health. Off until the user taps "Connect Apple Health". Year One only reads sleep analysis (never writes), works it out on the phone, and keeps it on the phone: it isn't sent to our servers or shared. It's used to notice a change from the user's usual sleep (an early warning sign they choose) and to show sleep in the weekly review.

Year One Plus (auto-renewing subscription, monthly or yearly, in the Profile and on any Plus feature): the plan builder by stage, the calendar view, weekly review and summary, monthly recovery capital checks after the first, sleep from Apple Health, and a sponsor or coach view. Everything for safety and the core program stays free (Support, Not Alone, 988 and 911, check-ins, the plan, appointments, medication, the Seven, the Contract, messages). Members of a partner treatment program get Plus through their program. Restore purchases is on the Plus screen.

The app is not a medical device and gives no medical advice. Verified drug testing is shown as "Coming soon" and is not available in this version. 
```

## 5. App Privacy (the privacy "nutrition label")
**Tracking:** No. Year One doesn't track people across apps or websites. There is no third-party analytics or advertising SDK.

Data collected. All of it is **linked to the user**, **not used for tracking**, and used only for **App Functionality**:

| Category | Type | What it is |
|---|---|---|
| Contact Info | Email Address | Sign-in |
| Contact Info | Name | First name (shown to the user and on notes they choose to sign) |
| Health & Fitness | Health | Sober date, check-ins, a return to use, medication names, dose times and refill dates, appointments (therapy, IOP, psychiatry, probation…) and whether they went, the monthly recovery capital check (BARC-10 answers), whether the person has naloxone at home, Not Alone ratings (how strong obsessive thoughts were), warning signs they choose or report |
| Contacts | Contacts | Names and optional phone numbers the user types into their Seven (not read from the address book), and the user's own yes/no for "I share my location with them" |
| User Content | Audio Data | Voice messages that the user's invited family members send to them |
| User Content | Other User Content | Letters to self, journal, plan, Contract, Pass it on notes, weekly reviews, "What my experience shows me" lists |
| Purchases | Purchase History | The App Store's record of a Year One Plus subscription (transaction id, plan, renewal date), to turn Plus on |
| Identifiers | User ID | Account ID |
| Identifiers | Device ID | Push notification token (only when push is set up) |
| Other Data | Other Data Types | Optional state or country typed by the user, reminder settings, time zone |

Also collected but **not linked to the user** (Diagnostics → Crash Data, App Functionality): anonymous error reports with personal text removed.

Not collected: sleep from Apple Health (read and kept on the device only, never sent to us, so it isn't "collected" in Apple's sense), location from the device (location sharing happens in Find My or Google Maps, outside Year One), contents of texts (group texts and weekly summaries open Messages and are sent by the user), photos, browsing, purchases, financial info, search history, sensitive info beyond the above, diagnostics, usage data.

## 6. Age rating (questionnaire answers)
| Question | Answer |
|---|---|
| Alcohol, tobacco or drug use or references | **Frequent / intense**. The app is about recovery from substance use. It never encourages use. |
| Medical or treatment information | **Infrequent / mild**. It tracks medication and sessions and gives no medical advice. |
| User-generated content | **Yes**: moderated member notes and private messages from invited family. |
| Messaging or chat | No open chat between members |
| Unrestricted web access | No |
| Gambling, contests, violence, sexual content, profanity, horror | None |

Expect a rating of **18+** (or 17+ under the older scale). That matches the Terms, which say the app is for adults 18 and older.

## 7. Pricing and availability
Free to download, with an optional auto-renewing subscription (Year One Plus, monthly or yearly; see docs/plus.md). Start with the United States only: crisis numbers (988 and 911) and Never Use Alone are U.S. services.

## 8. Export compliance
The app uses only standard HTTPS encryption, so it's exempt. `ITSAppUsesNonExemptEncryption` is set to false in `mobile/app.json`, so App Store Connect won't ask on each build.

## 9. Build and upload
From `mobile/`, with an Expo account (free):
```
npx eas-cli@latest login
npx eas-cli@latest init            # creates the EAS project and adds its ID to app.json
npx eas-cli@latest build -p ios --profile production --auto-submit
```
EAS signs into your Apple Developer account, creates the certificates and provisioning profile, builds in the
cloud (about 15–25 minutes) and uploads the build to App Store Connect. Apple then processes it (10–30 minutes). Then pick the build under version 1.0 in App Store Connect, and submit for review.

## Before you submit: checklist
- [ ] yearoneapp.com is live (privacy, support, terms and /r/ must load).
- [ ] support@yearoneapp.com receives email (set up forwarding at GoDaddy).
- [ ] Your company's legal name is in the copyright line, and in the privacy policy and terms if you want it there.
- [ ] Lawyer review of the privacy policy and terms (health-related data).
- [ ] Crisis numbers re-verified: 988, 911, Never Use Alone 800-484-3731.
- [ ] At least one moderator added in Supabase (`insert into public.moderators (user_id) values ('<their user id>')`), so Pass it on notes can be approved.
- [ ] Supabase Auth → URL Configuration: Site URL `https://yearoneapp.com/app/`, so sign-up confirmation emails link to the right place.
