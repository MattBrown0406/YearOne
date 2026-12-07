# Year One Plus

## What's free, always
Everything that keeps someone safe (Support, Not Alone, 988 and 911, Reach my program, the return-to-use flow,
naloxone), being honest (check-ins, the day count, reporting a return to use), what other people give (messages from
family and from a program, the alumni community), the plan itself (meetings, appointments with "Did you go?",
medication and refills), the Seven, the Contract, warning signs, rewards, Pass it on, data download and deletion,
and the first recovery capital check. Losing Plus never takes anything away: past reviews, checks and history stay.

## What's Plus
The plan builder by stage, the calendar view, the weekly review and weekly summary setup (a summary already in the
Contract keeps working), monthly recovery capital checks after the first, sleep from Apple Health, and the sponsor or
coach view. The Apple Watch app is free (it includes Not Alone).

## Who has it
- An App Store subscription: `com.yearone.recovery.plus.monthly` or `.plus.yearly` (create both in App Store Connect,
  one subscription group "Year One Plus"; add an introductory offer only if you want a free trial).
- A treatment program seat (enrolled in an active center).
- A hardship grant ("I can't afford it right now": 3 months, renewable, no questions). Hidden and refused by the server
  until Year One has 1,000 accounts (`plus_hardship`, `plus_status.hardship_open`).

## How it's verified
The app sends Apple's signed StoreKit 2 transaction (JWS) to `iap-verify`, which checks the certificate chain up to
Apple Root CA - G3 (by fingerprint), Apple's marker extensions, the signature, the bundle id and product, then records
`entitlements`. `iap-notify` receives App Store Server Notifications V2 (renewals, expiry, refunds): set its URL
(`https://akrfdndkswugtncxvbfp.supabase.co/functions/v1/iap-notify`) in App Store Connect for Production and
Sandbox, Version 2. Purchases carry the account id as `appAccountToken`. Tests: `supabase/functions/_shared/apple.ts`
was tested with forged chains (wrong root, changed payload, missing extension, wrong key: all refused).

## No prompts in hard moments
Plus cards never appear on Today for people without Plus, and nothing in Support, Not Alone or the return-to-use flow
asks anyone to pay. The Plus screen opens only from the Profile, the Plan tab or a Plus feature.
