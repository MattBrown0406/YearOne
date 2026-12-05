# Moderation: Pass it on and Lighthouse

People in their first week are the most vulnerable people the app serves. Anything that reaches them from
another member is screened by software and then by a person, and can be reported afterwards.

## Pass it on notes

**1. Automatic checks when a note is sent** (`community_notes_screen` trigger)
- **Refused outright, with a clear message to the writer:** links, email addresses, phone numbers,
  usernames, and requests to move the conversation elsewhere (Instagram, Snapchat, WhatsApp, "text me",
  payment apps). Newcomers must never be contacted outside the app.
- **Flagged for the reviewer** (the note still waits for a person):
  - use-permissive or "relapse is part of recovery" framing
  - self-harm or crisis words
  - substances named
  - put-downs or profanity
  - "lol" or "jk"
  - very short notes
  - shouting
  - asking to be contacted
- The writer can't set the date, the status or who wrote it. At most five notes a day.

**2. Human review** (`moderation_queue()` and `moderate_community_note(id, status, note)`)
- Every note stays `pending` until a moderator approves it. The queue shows flagged notes first.
- Moderators are listed in `public.moderators`, which only the team can change (service role).
  A moderator can't review their own note.
- **Approve a note only if all of these hold:**
  - It would help someone in their first week stay sober today: encouragement, a practical tip, or honest hope.
  - It doesn't say or suggest that relapse is a normal or expected part of recovery, and doesn't make using
    sound acceptable, safe or deserved.
  - It doesn't name or describe substances, amounts or ways to use.
  - It has no contact details, no requests to connect, no sales and no recruiting.
  - It doesn't preach a single path as the only way.
  - It has no shaming, sarcasm, jokes at a newcomer's expense, or "trolling".
  - It contains nothing that identifies the writer or anyone else.
- When in doubt, hide it. Hiding is invisible to the writer; their note simply never reaches anyone.
- **Crisis content:** if a note suggests the writer is in danger, don't just hide it. Follow the team's
  crisis protocol. The app shows the writer 988 and 911 everywhere, and the team can reach them through
  their account email.

**3. Reports from people who received a note** (`community_note_reports`)
- Every Pass it on note shown has "Report this note" (on postcards, in Ride it out and in Rewards), with four reasons:
  - It doesn't help anyone stay sober.
  - It is hurtful or encourages using.
  - It tries to make contact outside the app.
  - Something else.
- One report hides the note for everyone at once and sends it to the admins (the number is a setting).
  A first violation suspends the writer for 24 hours, and a second results in deletion. See `docs/admin.md`.
- Limits that stop one account from hiding everyone's notes: a member can report at most 10 notes a day, can't
  report their own note or one still waiting for review, and can't report while suspended. Who reported a note
  is never shown, not even to moderators. A suspended member also can't send notes during the hour their old
  sign-in still works.

**4. Blocking** (`block_note_writer(note_id)`): when reporting, a person can also stop seeing notes from that
writer. The writer stays anonymous. The block is stored on the server and the feed leaves their notes out.

**Reviewing:** the admin portal (`docs/admin.md`) has the review queue, reports, member actions and the audit log. The team should also review the flag word lists regularly.

## Lighthouse mentoring (not built: design only)

The app shows Lighthouse as "Coming soon". The idea: after 6 months of continuous sobriety, a member can
volunteer to check in once a week, inside the app, with someone in their first 30 days. A mentor is a
person with real influence over someone very fragile. So nothing goes live until all of this exists:

- **Eligibility:** at least 180 days of continuous sobriety in the app, and ideally verified testing once it
  launches. A clean record in Pass it on (no hidden notes or upheld reports). The applicant is 21 or older.
- **Application and screening:**
  - A written application and a video interview with the team.
  - Two references, at least one from their recovery community (a sponsor, counselor or program staff).
  - An identity check.
  - A background check through a consumer reporting agency, with the applicant's written consent and
    FCRA-compliant handling. Criteria are set with counsel.
  - A signed code of conduct.
- **Training before any match:** role and boundaries, not acting as a sponsor or clinician, recognizing a
  crisis and handing off to 988 or 911, mandatory reporting, privacy, and the app's language rules.
- **How mentoring works in the app:**
  - All contact stays inside the app: structured weekly check-ins and short messages.
  - No phone numbers, no photos and no meeting in person through the app.
  - Matching is by the team, never self-chosen. Mentee and mentor share a first name and region only.
  - The newcomer chooses whether to accept, can end the match with one tap, and can report at any time.
- **Supervision:**
  - Messages are screened the same way as Pass it on.
  - A staff supervisor reviews flagged messages, checks in with each mentor monthly, and can pause a mentor at once.
  - A mentor who reports a return to use steps back automatically, with no shame, and can reapply after
    another 180 days.
- **Before launch:** legal review (liability, insurance, background-check law, minors excluded), a
  documented safeguarding policy, and a pilot with a small group of mentors chosen by the team.
