# Year One: product design

## Thesis

The best one-year outcomes in addiction medicine come from monitored programs for physicians and pilots. These programs combine years of structure, random testing, a case manager, consequences and rewards. Year One offers a voluntary, self-authored version of that structure to anyone, for 365 days, and the person in recovery owns it.

**How it differs from the founder's other products**
- **Family Bridge:** the family holds the frame, and the person in recovery is a member who sees less.
- **Sober Helpline:** serves families in crisis.
- **Year One:** the person owns the app. Family sees only what the person chooses to share, through the Contract.

**North-star metric:** the share of enrolled people who reach 365 continuous days.

**Second metric:** how many people are still in the app at month 12. Most health apps lose most of their users within a month, so retention is the real test.

## 1. The year has a shape

Risk is not spread evenly across the year, so the app isn't either.

| Phase | Days | Main risk | Focus |
|---|---|---|---|
| Landing | 1–14 | The gap between discharge and the first appointment; overdose risk from lost tolerance | Every hour of the first two weeks is planned before discharge |
| Build | 15–90 | The early high fades; sleep, mood and boredom | Routine, the Seven, sleep |
| Prove | 91–180 | Complacency, and meetings start to drop off | Commitments, service to others |
| Own | 181–365 | Real life returns: money, relationships, holidays | Rebuilding a life, purpose |

**Known storms.** At intake the person names hard dates. Examples include birthdays, holidays, the anniversary of a death, paydays, court dates, the day they leave sober living, the day insurance ends, and the day of the week they used to start using. A plan for each opens 14 days before the date.

## 2. Core mechanics

1. **The Contract.** Written on a strong day, it sets:
   - verified-testing frequency, once the premium testing feature launches
   - who hears about verified results
   - who the person calls at their first sober moment after using (never under the influence)
   - the step up in care after a return to use
   - what a return to use never takes away

   **Stricter terms take effect immediately. Looser terms wait 72 hours, and the witness is told.**
2. **The reward center.** Non-money rewards: see [reward-center.md](reward-center.md).
3. **Recovery capital as the real scoreboard.** The person answers the BARC-10 survey weekly, and the result is shown as a house: housing and health are the foundation; work, money and legal status are the walls; people and purpose are the roof. Each weak spot becomes a mission, such as getting a state ID, opening a bank account, clearing a record, or reinstating a license. A peer coach helps.
4. **The Seven.** Seven people the person will call. The app tracks the last real conversation with each one and suggests one call a day for the first 90 days. When contact with all seven goes quiet, that is flagged as an early warning.
5. **An early warning system the person owns.** Opt-in signals, analysed on the device only:
   - sleep falling apart
   - phone use late at night
   - being near old using spots or liquor stores
   - paydays and missed meetings
   - calls to numbers tagged as part of their "old life"

   Warnings go to the person first. Anyone else hears only what the Contract says they should.
6. **Ride it out.** A 15-minute guided routine for obsessive thoughts about returning to use. It shows the person's own letter for a hard day and a message from their people for moments like this, then:
   1. the person's Day One Tape (a message recorded in detox)
   2. a call to the next person in the Seven
   3. a message from someone at one year
   4. something physical: step outside, eat, cold water

   It ends with "Still here?", and each time the person rides it out is counted.

## 2b. The recovery plan

The person builds their own plan, and it is measured every week. Success is defined by what they do, not only by the day count.

| Pillar | What the person sets | What is measured |
|---|---|---|
| Meetings | A weekly target and a home group (name, day, time) | Meetings logged this week against the target |
| Therapy and treatment | Sessions: therapy, IOP or group, psychiatry, peer coach (day and time) | Sessions attended against sessions scheduled |
| Medication | Name and dose, times each day, days of supply left | Doses taken against doses scheduled; 30-day adherence; refill countdown, warning at 3 days |
| Service and connection | Commitments from the Service Board or their own | Each commitment kept this week |
| In person | A weekly goal | Meetings, sessions and service attended face to face. Phone calls don't count here, by design. |

**How a week is scored**
- The week's score is the average of each pillar's completion, capped at 100%.
- A week counts as kept at 80% or more.
- Each week's score is locked when the week ends.
- Items added mid-week count only from the day they were added, so changing the plan never rewrites past weeks.
- A kept week brings a postcard. Kept weeks are counted separately from the day count, so someone who returns to use still sees the weeks they kept.

**Today shows today's plan as a checklist** (doses due, home group, sessions, service), plus "I went to a meeting".

**The Service Board** exists to fight isolation with things to do in person, not only calls:
- **Home group service:** greeter, chair setup, literature table, making the coffee.
- **Carrying the message:** an H&I panel at a detox opens at 90 days; coffee with a newcomer matched through Pass it on opens at 60 days.
- **Community volunteering:** food bank, Habitat build day, animal shelter, reading with seniors, community garden.
- **Getting out and connecting:** sober softball, a recovery hiking club, recovery yoga.

In production, organizers or meeting secretaries confirm attendance, for example with a QR check-in. Listings come from local home groups and partner nonprofits.

## 3. Returning to use

**Relapse is part of addiction, not part of recovery.** Year One never presents a return to use as normal, expected or part of the journey. Using is the addiction; telling the truth and coming back is recovery.

**The first screen leads with progress and today's wins.** Help with obsessive thoughts and reporting use sit behind a Support button at the top and a support card at the bottom. Crisis numbers are always one tap away.

When the person reports use, or a test is positive, the day count resets honestly. The goal of what follows is to get them safe and back into care fast:

1. **Safety.** Tolerance has dropped, so overdose risk is high. Remind them about naloxone and not using alone. Show the Never Use Alone line, 911 and 988.
2. **Call at the first sober moment**: the person named in the Contract, not while under the influence. Safety calls to 911 or 988 never wait.
3. **Step up care this week**, the step named in the Contract. In production this hands off to ReferralFit.
4. **A 72-hour plan.**

The message is: "Using was the addiction. Telling the truth is recovery." Bricks, opened letters, kept weeks, times they rode out obsessive thoughts and notes sent all stay. The level resets to 1 and returns after three kept days. The next sealed letter waits for its milestone again. Ladder rungs pause and return after two clean weeks.

A human recovery check-up every quarter is part of the year (the "recovery management checkup" model).

## 4. The human layer

- **A peer recovery coach for the year:** a quarterly check-up and a weekly text. Because the app handles routine work, one coach can follow roughly 50 to 100 people.
- **Lighthouse mentoring,** from day 180.
- **Physical milestone tokens** in the mail, and a one-year ceremony.
- **Medication counts as recovery when taken as prescribed,** including medications for opioid use disorder and for alcohol. The app warns about prescription refill gaps.
- **For the first 90 days,** the app helps fill evenings and weekends with planned activities.

## 5. Connections to the other products

- **Starts in treatment.** A treatment center's alumni coordinator enrolls the person before discharge and plans days 1 to 14 with them.
- **Family Bridge.** The person chooses what is shared with family. Family records postcards and sealed letters from inside Family Bridge, and the Trust Ladder there is the same idea.
- **ReferralFit.** A return to use that needs a higher level of care becomes a warm referral.
- **Who pays.** Treatment centers buy seats as their alumni program, in exchange for anonymized one-year outcomes. Employers, employee assistance programs and drug courts are other buyers. The product is not sold as a prescription app.

## 6. MVP

**Version one:**
- Year map and known storms
- The Contract with the 72-hour cooling-off
- The Seven and the daily call
- Ride it out, with the Day One Tape
- Return-to-use protocol
- Reward center: Postcards (with the personalized library), sealed letters, Trust Ladder, Proof Wall, Pass it on
- Weekly BARC-10 survey

**Phase 2:**
- Verified testing (premium): observed, lab-backed testing through a lab partner, shown as "Coming soon" until then
- The early warning system
- A console for coaches
- Treatment-center enrollment
- Family Bridge message recording

## 7. Risks and open questions

- **42 CFR Part 2** applies when a treatment program enrolls someone. Settle it in the attorney review covering all of the founder's products.
- **No money rewards** in version one. A self-funded deposit option is a possible later opt-in, after legal review.
- **Early warning data never leaves the phone** unless the Contract says it should.
- **No shame mechanics.** No public rankings of day counts and no comparing streaks.
- **Crisis numbers** must be verified before launch.
- **Family messages need coaching** so they carry no guilt.
