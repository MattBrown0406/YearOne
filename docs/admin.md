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
  - **suspend** them: they're blocked from signing in, their data is kept, and their Pass it on notes are hidden by default
  - **restore** them
  - **delete** them: everything goes, permanently, and you type DELETE to confirm

  Every action asks for a reason, which goes in the audit log.
- **Pass it on:** notes waiting for review, flagged ones first, with the automatic flags shown. **Approve** or
  **Hide**. You can't review your own note. Guidelines are in `docs/moderation.md`.
- **Reports:** reported notes, grouped, with the reasons and counts. **Hide the note**, **Keep the note** (this also
  restores a note hidden by three reports), or **Act on the writer's account** to suspend or delete it.
- **Audit log:** every admin and moderator action, with who did it and when.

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
