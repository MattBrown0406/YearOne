# Admin portal

**Where:** https://www.yearoneapp.com/app/admin. Sign in, then open your profile (the initial on Today) and tap
**Admin portal**, or go to that link directly. It works on a computer or a phone.

## Roles
| Role | Can |
|---|---|
| **Admin** | Everything: members, roles, suspend, restore and delete accounts, the review queue, reports, and the audit log |
| **Moderator** | Review Pass it on notes and reports. They don't see who wrote a note, and they can't manage members |
| **Member** | Use the app. No portal access |

Change a role in **Members** → tap the person → **Role**. You can't remove your own admin role, or suspend or
delete your own account. Another admin has to.

## Tabs
- **Overview:** members, new and active this week, suspended accounts, notes waiting for review, open reports,
  and family invites and messages. Counts only.
- **Members:** search by email or first name. Members with open reports come first. Tap someone to:
  - **change their role**
  - **suspend** them for 24 hours: this counts as a violation (see below)
  - **restore** them
  - **delete** them: everything goes, permanently, and you type DELETE to confirm

  Every action asks for a reason, which goes in the audit log.
- **Pass it on:** notes waiting for review, flagged ones first, with the automatic flags shown. **Approve** or
  **Hide**. Notes written by an admin are approved when sent and skip the queue (links and contact details are
  still refused). A moderator can't review their own note. Guidelines are in `docs/moderation.md`.
- **Reports:** reported notes, grouped, with the reasons and counts. **Hide the note**, **Keep the note** (this puts
  it back where members can see it), or **Act on the writer's account** to suspend or delete it.
  It also shows how many earlier violations the writer has.
- **Audit log:** every admin and moderator action, with who did it and when.
- **Settings:** how many reports hide a note. It starts at 1, so a single report hides the note for everyone and
  sends it to you.

## Reports and violations
1. **A report hides the note at once.** By default one report is enough; raise the number under Settings as the
   app grows. The note stays hidden until you decide.
2. **You're notified in the app.** Admins and moderators see "Waiting for you" on Today when a reported note or a
   note to review is waiting.
3. **First violation:** suspend the writer from the report, which blocks sign-in for **24 hours**.
   - Signing in during that time shows: "This account is suspended for violation of community guidelines.
     Please log in again tomorrow to reinstate your account. A second violation will result in account deletion."
   - On their first sign-in afterwards, they see the message you judged a violation, and a warning that a second
     violation means deletion. They tap "I understand", and it doesn't appear again.
4. **Second violation:** the portal marks the member's earlier violations and suggests deletion. You decide.
5. **Restore** ends a suspension early if you change your mind. The violation stays on record.

Members accept the Community Standards (https://www.yearoneapp.com/community-standards/) when they create an
account. The time they accepted is stored with their account.

## What admins can't see
The portal shows account details only: email, first name, state, join date, last sign-in, and how many notes
someone has passed on. Nobody in the portal can see a member's check-ins, sober date, plan, medication, journal,
letters or messages from their people. That stays theirs.

## How it's built
- Every portal action goes through the `admin` server function (`supabase/functions/admin`). It checks the
  caller's role on each call and writes to `admin_audit`.
- Suspension bans the sign-in account until it's restored. Deletion removes the account, and its voice
  notes and data cascade.
- Roles live in `public.admins` and `public.moderators`. To add the very first admin, use SQL:
  `insert into public.admins (user_id) select id from auth.users where email = '<their email>';`
