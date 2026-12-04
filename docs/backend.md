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
6. **The app reads undelivered postcards** (`delivered_at is null and status = 'ready'`), draws one after a verified sober day, and sets `delivered_at`. Audio plays through a short-lived signed URL:
   ```js
   const { data } = await supabase.storage.from('postcard-audio').createSignedUrl(audio_path, 300)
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
