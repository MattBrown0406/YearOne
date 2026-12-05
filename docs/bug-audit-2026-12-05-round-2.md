# Bug audit, round 2: December 5, 2026

A second full audit before App Store submission, by three independent reviewers: the iPhone app, the backend
(database rules and the admin function, tested against the live project) and the website with the family
recorder. Every fix was retested: unit tests, typecheck, the iOS bundle export, the 19-step end-to-end run on
the web build against the live backend, a suspension-notice check, and 21 backend checks of the moderation rules.

## App (iPhone)
- The tab bar was squeezed on Face ID iPhones (its height didn't include the home indicator).
- The keyboard covered fields and Save buttons in sheets.
- The audio plugin declared background audio and an Android microphone permission the app doesn't use
  (a common App Store rejection).
- No privacy policy link in the app. Sign-in and Profile now link the privacy policy and Community Standards,
  and Profile shows the support email.
- Crisis numbers (988, 911) were missing during onboarding.
- Onboarding and Reminders could get stuck if the notification prompt failed.
- The "Your access is restored" notice could show during the suspension (an old sign-in stays valid for up to
  an hour) and then never again. It now waits for the full 24 hours.
- On iPhones, a celebration opening as a sheet closed could fail to appear and leave every sheet, Support
  included, unable to open until a restart. The two now hand over cleanly.
- Status bar text was unreadable on the dark sign-in and loading screens; the admin portal header ran off-screen.

## Backend
- One member could hide every Pass it on note by reporting each one. Reports are now limited to 10 a day, can't
  target your own or unreviewed notes, and members can set only the note and reason.
- Moderators could see who reported a note. They can't any more.
- Notes could be moderated without an audit entry through an old database function; it's no longer callable.
- A moderator could approve their own note through "keep after reports". Refused now.
- A strike could record someone else's note as the member's violation; suspending twice recorded two strikes.
- Failed writes (audit log, roles, strikes, voice-note removal) were reported as success. They now fail loudly,
  and there must always be at least one admin.
- A suspended member could still post or report for up to an hour. Refused now.
- The members list would have broken past a few hundred members.

## Website and recorder
- Family voice notes now record as AAC/MP4 first, which the iPhone app can play.
- The recorder no longer loads Google Fonts, works on older iPhones, handles double taps and missing
  microphones, and shows the policies and 988/911.
- Side margins on phones, a way to pause the hero animation, keyboard focus outlines.
- The privacy policy now lists Expo (push notifications) and covers people invited to send messages.

## Still open
- Voice notes recorded in Firefox are WebM, which the iPhone app may not play. Fix: convert on the server.
- Several new accounts could each hide 10 notes a day. Consider counting reports only from accounts older than
  a day once the app is busier.
- Turn on leaked-password protection in Supabase Auth.
- Add the company's legal name and contact address to the privacy policy and terms.
