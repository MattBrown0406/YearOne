# Backend: Supabase

- **Project:** `akrfdndkswugtncxvbfp` (us-west-1), in MattBrown0406's Org.
- **API URL:** https://akrfdndkswugtncxvbfp.supabase.co
- **Source of truth:** `supabase/migrations/` (schema) and `supabase/functions/` (edge functions).

## How postcards from people work

1. **The person adds someone** they want to hear from: a row in `contributors` (name and relationship).
2. **The person creates an invite link** for that contributor:
   ```js
   const { data: token } = await supabase.rpc('create_contributor_invite', { p_contributor_id })
   // link: <recorder page>/?t=<token>   (expires in 60 days; revoke by setting revoked_at)
   ```
   Only a SHA-256 hash of the token is stored, so the raw link is shown once.
3. **The contributor opens the link** (`recorder/index.html`). They choose a kind of message: encouragement (`postcard`), a milestone letter (`milestone`, sealed until 30, 60 or 90 days or 6, 9 or 12 months, up to 4,000 characters), or a message for hard moments (`hard_moment`). The link can preselect one with `&p=milestone&m=90` or `&p=hard`. No account is needed. They record a voice postcard (up to 90 seconds in the page, 120 accepted by the server) or write one (up to 1,000 characters). They can add a written version of a voice note, and can mark it "save for a big moment".
4. **The `send-postcard` edge function** checks the link and stores the message, with its `purpose` and, for letters, `open_at_days`:
   - It rejects expired, revoked or disabled links.
   - It allows 10 postcards per contributor per day.
   - It accepts webm, ogg, mp4/m4a, mp3, wav and aac audio, up to 10 MB.
   - Audio goes to the private `postcard-audio` bucket at `<owner_id>/<postcard_id>.<ext>`.
   - Tier: "big moment" becomes `b` (rare); 20 seconds or more of audio, or 160 or more characters, becomes `m`; anything else is `s`.
5. **The app reads messages by purpose.** Postcards are drawn on kept days, milestone letters unseal at `open_at_days` of the current run, and hard-moment messages are always available.
6. **The app reads undelivered postcards** (`delivered_at is null and status = 'ready'`), draws one after a kept day, and sets `delivered_at`. Audio plays through a short-lived signed URL:
   ```js
   const { data } = await supabase.storage.from('postcard-audio').createSignedUrl(audio_path, 900)
   ```

## Security (row-level security on every table)

- **Each person reads only their own** profile, contributors, invites, postcards and audio files.
- **Nobody can insert postcards directly.** Only the edge function can, using the service role. Users can only update `delivered_at` and `status`.
- **The person can delete audio sent to them.**

## Tested on 2026-12-04, against the live project

All test data was deleted afterwards.

- **Greeting lookup:** worked for a valid link; a bad link was refused.
- **Sending:** a written postcard and a voice postcard (WAV, and WebM from a browser microphone) were accepted. Unsupported formats, empty text and over-long audio were rejected, and the 11th postcard in a day was refused.
- **Row-level security:** a stranger saw 0 postcards, audio files and invites. The owner saw their own and could mark them delivered. Forged inserts were denied.
- **Playback:** the owner played audio through a signed URL; access without signing in was refused.

## Before real users

- **Supabase Auth settings:** turn on leaked-password protection and set up custom SMTP.
- **Host `recorder/index.html`** on the app's domain.
- **Legal review.** Messages from family about someone's recovery are sensitive. Supabase signs a BAA only on its Team plan with the HIPAA add-on; settle this in the attorney review alongside 42 CFR Part 2.
- **Message coaching:** optionally hold a contributor's first postcard for a coach to review (`status = 'hidden'` until approved).

**Tested on 2026-12-04, after adding message purposes (version 2 of the function):**
- A milestone letter without a valid milestone, an unknown purpose, and a 2,000-character postcard were all rejected.
- A 2,000-character milestone letter was accepted.
- In the browser, the recorder page preselected a 6-month letter from the link, and sent a milestone letter, a voice message for hard moments, and a "big moment" postcard. All were stored with the right purpose.
- All test data was deleted.

## Reminders (push notifications)

- **Tables:**
  - `notification_prefs`: one row per member, created at signup. It holds on/off, discreet text (on by default), time zone, morning and evening times, quiet hours, and which kinds are on.
  - `push_tokens`: each device's Expo push token.
  - `checkins`: one row per day, sober or not.
  - `notification_log`: one row per member, kind and local day, so a reminder is never sent twice in a day.
- **Function `send-reminders`** (requires a signed-in user or the service-role key):
  - **Scheduled run** (service role, every 15 minutes) sends what's due in each person's time zone:
    - a morning check-in, or "Thinking of you" after three days without a check-in
    - the evening nudge, only if today has no check-in
    - the evening before a milestone
  - **Rules:** quiet hours, at most 4 a day, and nothing on a day the person reported a return to use.
  - **Signed-in member:** `{"action":"preview"}` lists today's reminders; `{"action":"test"}` sends a test to their own devices.
  - **Devices that uninstalled:** Expo reports them as `DeviceNotRegistered`, and those tokens are deleted.
- **Not yet server-side:** dose, meeting, service and hard-date reminders need plan data that isn't in the database yet, so the app schedules them on the device for now.
- **To turn on the schedule:** add a Supabase Cron job (Dashboard → Integrations → Cron) that calls `send-reminders` every 15 minutes with the service-role key. Nothing is scheduled yet, because there is no app to receive notifications.

**Tested on 2026-12-04 with a temporary member (since deleted):**
- **Access:** requests without a signed-in member were refused.
- **Settings at signup:** default reminder settings were created automatically.
- **Preview** returned what was expected:
  - with no check-ins: "Thinking of you", the evening-before-milestone note, and the evening nudge
  - after a sober check-in: the morning reminder and the milestone note, with no evening nudge
  - on a return-to-use day: nothing
- **Test send:** reached Expo's push service, which rejected the fake device token as expected (`DeviceNotRegistered`).

## App state, Pass it on and accounts (December 2026)
- **`user_state`:** the person's app state. Written only through `save_user_state(state, base_version)`, which
  refuses a save that isn't based on the latest version. The app then merges and retries (`mobile/src/domain/sync.ts`).
- **`community_notes`:** Pass it on notes.
  - Inserted with only `body, signer, region, days_sober`.
  - Read only through `community_feed()`: approved notes from others, signature fields only.
  - Screening, review and reports: see `docs/moderation.md`.
- **`claim_push_token(token, platform)`:** registers this device for the signed-in person.
- **Function `delete-account`:** deletes the signed-in person's voice notes and account. Everything else cascades.
