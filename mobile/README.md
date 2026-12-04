# Year One: Addiction Recovery (app)

The production app: Expo SDK 58 (React Native, expo-router), backed by the Supabase project in `../supabase`.
It runs on iOS, Android and the web from one codebase. The store name is "Year One: Addiction Recovery";
the name under the icon and on notifications is "Year One", so the lock screen stays discreet.

## Run it

```bash
npm install
npx expo start          # press i, a or w
npm test                # domain logic tests (vitest)
npm run typecheck
npm run build:web       # static web build in dist/, with the family recorder page at /r/
```

The Supabase URL and publishable key are built in (they are public by design; row-level security protects the data).
Override them with `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY` and `EXPO_PUBLIC_RECORDER_URL`.

## How it's built

- `src/domain/`: all product rules as plain TypeScript with no React: dates, the Proof Wall, levels, the
  postcard library and picker, the plan and weekly scores, reminders, the Contract, return to use and milestones.
  Every rule here is covered by `src/domain/__tests__`.
- `src/lib/store.tsx`: the person's state lives on the phone first (AsyncStorage) and is mirrored to
  `user_state` (newer copy wins). Profile and reminder settings are also written to `profiles` and
  `notification_prefs`; each check-in and return to use is written to `checkins`.
- `src/lib/remote.ts`: postcards, milestone letters and hard-moment messages from the person's people
  (`postcards`), approved Pass it on notes (`community_notes`), and invites (`contributors`,
  `create_contributor_invite`). Voice notes stream from the private `postcard-audio` bucket with short-lived links.
- `src/lib/notify.ts`: reminders are scheduled on the phone from the same rules the tests cover: discreet text,
  quiet hours, at most four a day plus dose times, nothing on a return-to-use day.
- `app/`: sign in, onboarding, and the five tabs (Today, Rewards, Seven, Year, Plan). Sheets live in `src/sheets/`.

## Before release

- Host the web build (with `/r/`) at yearoneapp.com. Invite links in the phone app point to `https://yearoneapp.com/r/`.
- Create an EAS project (`eas init`) so push notifications for arrivals can register; local reminders work without it.
- Moderation: Pass it on notes stay `pending` until a reviewer approves them. A reviewer tool is still to build.
- Verify every crisis number (988, 911, Never Use Alone 800-484-3731) before each release.
