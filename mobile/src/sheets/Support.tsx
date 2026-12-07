import React, { useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { AudioNote } from '../components/Audio';
import { Sheet, SheetTitle } from '../components/Overlays';
import { B, Btn, Card, Check, Choice, Chips, Field, H3, LinkBtn, Quote, Small, T } from '../components/ui';
import { addDays, fmtLong, pl } from '../domain/dates';
import * as D from '../domain/state';
import { dial, text, useActions } from '../lib/actions';
import { sendCommunityNote, type HardMessage } from '../lib/remote';
import { standardsUrl } from '../lib/config';
import { useLoaded } from '../lib/store';
import { C } from '../lib/theme';
import { LetterSheet } from './Letters';
import { BreatheSheet, ExperienceCard, ExperienceSheet, FindMeetingCard, GroupTextSheet, MeetingFinderSheet, Scale } from './Moment';
import * as M from '../domain/moment';
import { askSafe } from '../domain/weekly';
import { NaloxoneCard, SafeCheck, SelfCheckSheet, WarningSignsSheet } from './Weekly';
import { Report } from './Postcard';
import { ReachProgramCard } from './Reach';
import { useOrg } from '../lib/org';

export const NEVER_USE_ALONE = '800-484-3731';

export function CrisisCard() {
  return (
    <Card>
      <B>In crisis? Call or text 988, any time. In danger right now: 911.</B>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
        <Btn kind="ind" mini label="Call 988" onPress={() => dial('988')} style={{ marginTop: 6 }} />
        <Btn kind="ghost" mini label="Text 988" onPress={() => text('988')} style={{ marginTop: 6 }} />
        <Btn kind="ghost" mini label="Call 911" onPress={() => dial('911')} style={{ marginTop: 6 }} />
      </View>
    </Card>
  );
}

export const callPerson = (s: ReturnType<typeof useLoaded>['state']) => s.seven.find((p) => p.id === s.contract.call) || null;

export function SupportSheet() {
  const { state: s, server, openSheet } = useLoaded();
  const who = callPerson(s);
  const hard = D.hardLetters(s);
  const A = useActions();
  return (
    <Sheet testID="support">
      <SheetTitle kicker="Support" title="What do you need right now?" />
      <Btn kind="pri" label="I'm having obsessive thoughts about using" onPress={() => openSheet(<RideItOutSheet />)} testID="ride" />
      {who ? <Btn kind="ind" label={`Call ${who.n}`} onPress={() => A.logCall(who.id, true)} /> : null}
      {s.seven.some((p) => p.phone.trim()) ? <Btn kind="ghost" label="Text my whole Seven" onPress={() => openSheet(<GroupTextSheet />)} testID="group-text-open" /> : null}
      <Btn kind="ghost" label="Breathe with me for a minute" onPress={() => openSheet(<BreatheSheet />)} testID="breathe-open" />
      <Btn kind="ghost" label="Find an online meeting that starts soon" onPress={() => openSheet(<MeetingFinderSheet />)} />
      <Btn kind="ghost" label="What my experience shows me" onPress={() => openSheet(<ExperienceSheet />)} testID="exp-open" />
      {server.hard.length ? <Btn kind="ghost" label={`Messages from your people for hard moments (${server.hard.length})`} onPress={() => openSheet(<HardMessagesSheet />)} /> : null}
      {hard.length ? <Btn kind="ghost" label="Read the letter you wrote for a hard day" onPress={() => openSheet(<LetterSheet id={hard[hard.length - 1].id} />)} /> : null}
      <Btn kind="ghost" label="Write it out" onPress={() => openSheet(<WriteSheet mode="self" />)} testID="write-open" />
      <CrisisCard />
      <ReachProgramCard />
      {s.warn.signs.length ? <Btn kind="ghost" label="Check in on my warning signs" onPress={() => openSheet(<SelfCheckSheet />)} /> : <Btn kind="ghost" label="Choose my warning signs" onPress={() => openSheet(<WarningSignsSheet />)} />}
      <NaloxoneCard />
      <Card>
        <H3>I used</H3>
        <Small>Using is the addiction. Telling the truth is recovery. We'll get you safe, connected and back on your plan.</Small>
        <Btn kind="ghost" label="Help me reset honestly" onPress={() => openSheet(<ReturnToUseSheet />)} testID="used" />
      </Card>
    </Sheet>
  );
}

const HardCard = ({ h }: { h: HardMessage }) => (
  <Card>
    <B>{h.f}{h.r ? <Small> {h.r}</Small> : null}</B>
    {h.audioPath ? <AudioNote path={h.audioPath} duration={h.duration} /> : <Small>Written message</Small>}
    {h.x ? <Quote size={17} style={{ marginTop: 8 }}>{h.x}</Quote> : null}
  </Card>
);

export function HardMessagesSheet() {
  const { server, openSheet } = useLoaded();
  return (
    <Sheet>
      <SheetTitle kicker="For hard moments" title="From your people" />
      <Small>Recorded or written for exactly this: when obsessive thoughts about returning to use show up. Listen to as many as you need.</Small>
      {server.hard.map((h) => <HardCard key={h.id} h={h} />)}
      <Btn kind="pri" label="Not Alone: 15 minutes, step by step" onPress={() => openSheet(<RideItOutSheet />)} />
    </Sheet>
  );
}

function Timer() {
  const [end] = useState(() => Date.now() + 15 * 60_000);
  const [left, setLeft] = useState(900);
  useEffect(() => {
    const id = setInterval(() => setLeft(Math.max(0, Math.round((end - Date.now()) / 1000))), 1000);
    return () => clearInterval(id);
  }, [end]);
  return (
    <T style={{ fontSize: 56, lineHeight: 64, fontWeight: '800', textAlign: 'center', marginVertical: 10, fontVariant: ['tabular-nums'] }} testID="timer">
      {left ? `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}` : 'You did it'}
    </T>
  );
}

/** The day Not Alone was last opened in this session, finished or not. */
const lastRideOpen: { day: string | null } = { day: null };

export function RideItOutSheet() {
  const app = useLoaded();
  const { state: s, server, pools, today, setState, openSheet, replaceSheet } = app;
  const A = useActions();
  const [moved, setMoved] = useState([false, false, false]);
  const [more, setMore] = useState(false);
  // How strong the obsessive thoughts are, at the start and at the end: the person's own proof that they pass.
  const [b, setB] = useState<number | null>(null);
  const [a, setA] = useState<number | null>(null);
  const [ending, setEnding] = useState(false);
  const evidence = M.rideEvidenceLine(s.rides, s.ridden);
  // Late at night, or a second time today: ask first whether they're safe (it never blocks the steps below).
  const [safeAsk] = useState(() => {
    // Also counts a Not Alone opened earlier today and closed before "Still here".
    const again = lastRideOpen.day === today;
    lastRideOpen.day = today;
    return again || askSafe(s, today);
  });
  const contractPerson = callPerson(s);
  const finish = (before: number | null, after: number | null) => {
    const r = D.rodeItOut(M.logRide(s, before, after), today, pools);
    setState(r.state);
    const eased = before !== null && after !== null ? (after < before ? `It went from ${before} to ${after}. ` : `You stayed with it. `) : '';
    if (r.card) A.showCard(r.card, `${eased}You've gotten through obsessive thoughts ${pl(r.state.ridden, 'time')}, not alone.`);
    else replaceSheet(<RodeManySheet n={r.state.ridden} />);
  };
  const letters = D.hardLetters(s);
  const letter = letters[letters.length - 1];
  const hard = server.hard.length ? server.hard[s.ridden % server.hard.length] : null;
  const who = D.sevenNext(s);
  const note = pools.community[s.ridden % Math.max(1, pools.community.length)];
  let step = 0;
  return (
    <Sheet testID="ride-sheet">
      <SheetTitle kicker="Not Alone" title="Fifteen minutes. You don't do them alone." />
      <Small>Obsessive thoughts about returning to use rise, peak and pass. Stay with these steps until they do.</Small>
      {safeAsk ? <SafeCheck who={contractPerson ? { n: contractPerson.n, phone: contractPerson.phone } : null} /> : null}
      <Card>
        <H3>How strong is it right now?</H3>
        <Scale value={b} onChange={setB} testID="ride-b" />
        {evidence ? <Small muted={false} style={{ marginTop: 8, color: C.violet }} testID="ride-evidence">Your own record: {evidence}</Small> : null}
      </Card>
      <Timer />
      {letter ? (
        <Card>
          <H3>Your letter for a hard day</H3>
          <Small>{letter.f} wrote this for a moment like this one.</Small>
          <Quote size={17} style={{ marginTop: 6 }}>{letter.x}</Quote>
        </Card>
      ) : null}
      {hard ? (
        <View>
          <Small style={{ marginTop: 12 }}>From {hard.f}, for a moment like this</Small>
          <HardCard h={hard} />
        </View>
      ) : null}
      <Card>
        <H3>{++step}. Breathe</H3>
        <Small>One minute of slow breathing settles your body, so your thinking can catch up.</Small>
        <Btn kind="ghost" label="Breathe with me" onPress={() => openSheet(<BreatheSheet />)} testID="ride-breathe" />
      </Card>
      {s.profile.why.trim() ? (
        <Card>
          <H3>{++step}. Remember why</H3>
          <Quote size={17}>You're staying sober for {s.profile.why.trim().replace(/[.!]+$/, '')}.</Quote>
        </Card>
      ) : null}
      <ExperienceCard k={s.ridden} step={++step} />
      <Card>
        <H3>{++step}. Call someone</H3>
        {who ? (
          <>
            <Small>Next in your Seven: {who.n}{who.last ? `, last talk ${fmtLong(who.last)}` : ''}</Small>
            <Btn kind="ind" label={who.phone ? `Call ${who.n}` : `I called ${who.n}`} onPress={() => A.logCall(who.id, !!who.phone, true)} />
          </>
        ) : (
          <Small>Add the people you'd call to your Seven, so the right number is here next time. For now: 988 is answered any time.</Small>
        )}
        {s.seven.some((p) => p.phone.trim()) ? <Btn kind="ghost" label="Text my whole Seven" onPress={() => openSheet(<GroupTextSheet />)} testID="ride-group-text" /> : null}
      </Card>
      <FindMeetingCard step={++step} />
      {note ? (
        <Card>
          <H3>{++step}. From {note.f}{note.r ? ` · ${note.r}` : ''}</H3>
          <Quote size={17}>{note.x}</Quote>
          <Small style={{ marginTop: 4 }}>Passed on to you through Pass it on.</Small>
          <Report id={note.id} />
        </Card>
      ) : null}
      <Card>
        <H3>Write it out</H3>
        <Small>Put the thought on paper, or send a few words to someone.</Small>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          <Btn kind="ghost" mini label="To myself" onPress={() => openSheet(<WriteSheet mode="self" back />)} style={{ marginTop: 8 }} />
          <Btn kind="ghost" mini label="To my people" onPress={() => openSheet(<WriteSheet mode="person" back />)} style={{ marginTop: 8 }} />
          <Btn kind="ghost" mini label="To someone new" onPress={() => openSheet(<WriteSheet mode="new" back />)} style={{ marginTop: 8 }} />
        </View>
      </Card>
      <Card>
        <H3>{++step}. Move your body</H3>
        {['Step outside', 'Eat something', 'Cold water on your face'].map((x, k) => (
          <Check key={x} label={x} value={moved[k]} onChange={(v) => setMoved((m) => m.map((y, j) => (j === k ? v : y)))} />
        ))}
      </Card>
      {ending ? (
        <Card testID="ride-end">
          <H3>How strong is it now?</H3>
          <Small>You started at {b}.</Small>
          <Scale value={a} onChange={setA} testID="ride-a" />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn kind="ghost" label="Skip" style={{ flex: 1 }} onPress={() => finish(b, null)} />
            <Btn kind="pri" label="Done" style={{ flex: 1 }} disabled={a === null} onPress={() => finish(b, a)} testID="ride-done" />
          </View>
          <Btn kind="ghost" label="I need more help" onPress={() => setMore(true)} />
        </Card>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn kind="pri" label="Still here" style={{ flex: 1 }} testID="still-here" onPress={() => (b === null ? finish(null, null) : setEnding(true))} />
          <Btn kind="ghost" label="I need more help" style={{ flex: 1 }} onPress={() => setMore(true)} />
        </View>
      )}
      {more ? <CrisisCard /> : null}
    </Sheet>
  );
}

function RodeManySheet({ n }: { n: number }) {
  const { state: s, closeSheet } = useLoaded();
  const who = callPerson(s);
  return (
    <Sheet>
      <SheetTitle kicker="Not Alone" title={`Through it ${pl(n, 'time')}`} />
      <T>That's a hard day, and you're still here. Today's postcards for Not Alone are used up, so this one goes on the record instead.</T>
      <Small style={{ marginTop: 8 }}>Three or more in a day is worth a call tonight{who ? ` to ${who.n}` : ' to someone in your Seven'}.</Small>
      <Btn kind="pri" label="OK" onPress={closeSheet} />
    </Sheet>
  );
}

const STARTERS = {
  self: ['Right now the thought is telling me…', 'What I know is true:', "In the next hour I'll…", "The person I'm staying sober for:"],
  person: ["I'm having a hard moment. Can you talk?", 'Obsessive thoughts are loud today. Can you check in on me?', 'Not in danger, just need a voice. Call me when you can?'],
  new: ['It gets quieter. Not all at once, but it does.', 'Call someone before you think you need to.', "I'm in a hard moment too, and I'm still here."],
};

const addStarter = (cur: string, x: string) => {
  const t = cur.trim();
  return (t ? t + (/[.?!:…]$/.test(t) ? ' ' : '. ') : '') + x + ' ';
};

/** Writing as a way through obsessive thoughts about returning to use: to yourself, to one of your people, or to someone new. */
/** `back`: opened from inside another flow (Not Alone), so finishing returns there instead of closing everything. */
export function WriteSheet({ mode: m0, back }: { mode: 'self' | 'person' | 'new'; back?: boolean }) {
  const { state: s, today, setState, update, toast, closeAll: closeAllSheets, closeSheet } = useLoaded();
  const closeAll = back ? closeSheet : closeAllSheets;
  const [mode, setMode] = useState(m0);
  const [x, setX] = useState('');
  const [keep, setKeep] = useState(false);
  const [sign, setSign] = useState(true);
  const [withRegion, setWithRegion] = useState(true);
  const [to, setTo] = useState(s.seven[0]?.id || '');
  const [busy, setBusy] = useState(false);
  const ds = D.daysSoberOn(s, today);
  const intro = {
    self: "Get the thought out of your head and onto the page, where it's smaller. Only you will see this.",
    person: "Reaching out is the opposite of isolation. You don't have to explain it well.",
    new: 'Someone in their first week needs to hear that it can be done. Writing it can steady you too.',
  }[mode];
  const submit = async () => {
    const t = x.trim();
    if (!t) { toast('Write a few words first.'); return; }
    if (mode === 'self') {
      setState(D.addJournal(s, t, today, keep));
      closeAll();
      toast(keep ? 'Saved, and kept for a future hard moment.' : 'Saved. Only you can see it, under Rewards, Letters.');
    } else if (mode === 'person') {
      const p = s.seven.find((q) => q.id === to);
      if (!p) { toast('Add someone to your Seven first.'); return; }
      if (!p.phone) { toast(`Add a phone number for ${p.n} in your Seven to text them from here.`); return; }
      const sep = Platform.OS === 'ios' ? '&' : '?';
      Linking.openURL(`sms:${p.phone.replace(/[^\d+]/g, '')}${sep}body=${encodeURIComponent(t)}`).catch(() => toast("Couldn't open messages on this device."));
      setState(D.update(s, (n) => { const q = n.seven.find((y) => y.id === p.id); if (q) q.last = today; }));
      closeAll();
    } else {
      if (ds <= 0) { toast('You can pass a note on from tomorrow, your new day 1.'); return; }
      setBusy(true);
      try {
        const reg = sign && withRegion;
        const live = await sendCommunityNote({ body: t, signer: sign ? s.profile.name.trim() || 'Anonymous' : 'Anonymous', region: reg ? s.profile.region : '', days: ds });
        update((cur) => D.recordSent(cur, { m: null, x: t, signed: sign, withRegion: reg }, today));
        closeAll();
        toast(live ? "Sent. It's live now and can reach someone in their first week." : 'Sent. Once a reviewer approves it, it reaches someone in their first week.');
      } catch (e) {
        toast(e instanceof Error && e.message ? e.message : "Couldn't send. Check your connection and try again.");
      } finally {
        setBusy(false);
      }
    }
  };
  return (
    <Sheet testID="write-sheet">
      <SheetTitle kicker="Write it out" title={mode === 'self' ? 'Write to yourself' : mode === 'person' ? 'Write to one of your people' : 'Write to someone new in recovery'} />
      <Choice options={[['self', 'To myself'], ['person', 'To one of my people'], ['new', 'To someone new']]} value={mode} onChange={setMode} />
      <Small style={{ marginTop: 10 }}>{intro}</Small>
      {mode === 'person' ? (
        s.seven.length ? <Choice label="To" options={s.seven.map((p) => [p.id, p.r ? `${p.n} · ${p.r}` : p.n] as [string, string])} value={to} onChange={setTo} />
          : <Small style={{ marginTop: 8, color: C.coralInk }}>Add people to your Seven first (the Seven tab).</Small>
      ) : null}
      <Field label="Your message" multiline value={x} onChangeText={setX} maxLength={mode === 'self' ? 2000 : mode === 'new' ? 240 : 500} testID="write-x" />
      <Chips items={STARTERS[mode]} onPick={(v) => setX((cur) => (mode === 'new' ? v : addStarter(cur, v)))} />
      {mode === 'self' ? <Check label="Keep it as a letter for a future hard moment" value={keep} onChange={setKeep} /> : null}
      {mode === 'new' ? (
        <>
          <Check label="Sign with my first name" sub="Otherwise it's signed Anonymous with your days sober." value={sign} onChange={setSign} />
          {sign && s.profile.region.trim() ? <Check label={`Include where I live (${D.regionLabel(s.profile.region)})`} value={withRegion} onChange={setWithRegion} /> : null}
          <Small>Signed: {D.signature(sign ? s.profile.name.trim() || 'Anonymous' : 'Anonymous', sign && withRegion ? s.profile.region : '', ds)}</Small>
          <Small>Notes are read by a reviewer before anyone sees them, and must follow the Community Standards.</Small>
          <LinkBtn label="Read the Community Standards" onPress={() => Linking.openURL(standardsUrl()).catch(() => {})} />
        </>
      ) : null}
      <Btn kind="pri" disabled={busy} label={mode === 'self' ? 'Save' : mode === 'person' ? 'Send as a text' : 'Send to someone new'} onPress={submit} testID="write-done" />
      <Small style={{ marginTop: 10 }}>In danger right now? Call 911, or call or text 988.</Small>
    </Sheet>
  );
}

/** Reporting a return to use: safety first, the call, the step up, then an honest reset. */
export function ReturnToUseSheet() {
  const app = useLoaded();
  const { state: s, today, server, closeAll, toast } = app;
  const A = useActions();
  const { org } = useOrg();
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const who = callPerson(s);
  const nl = D.nextLetter(s, server.letters);
  const lvl = Math.max(s.level, s.prior);
  const next = (label: string) => <Btn kind="pri" label={label} onPress={() => setStep(step + 1)} testID="rtu-next" />;
  if (done) {
    return (
      <Sheet testID="rtu-done">
        <SheetTitle kicker="You told the truth" title="Using was the addiction. Telling the truth is recovery." />
        <T>You didn't hide it. That's what recovery looks like right now: get safe, stay connected, and go back to doing what was working.</T>
        <Small style={{ marginTop: 8 }}>Your new date is tomorrow, {fmtLong(s.soberDate)}.</Small>
        {org?.alerts ? <Small style={{ marginTop: 8 }}>You asked {org.short_name || org.name} to reach out if this happened. Their team will see a note during their hours.</Small> : null}
        <Btn kind="pri" label="OK" onPress={closeAll} />
      </Sheet>
    );
  }
  return (
    <Sheet testID="rtu">
      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }} accessibilityLabel={`Step ${step + 1} of 4`}>
        {[0, 1, 2, 3].map((k) => <View key={k} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: k <= step ? C.coral : C.line }} />)}
      </View>
      {step === 0 ? (
        <>
          <SheetTitle kicker="Right now" title="First, stay safe" />
          <T>Your tolerance has dropped. An amount you used to handle can now cause an overdose.</T>
          <T>• Keep naloxone (Narcan) within reach.</T>
          <T>• Don't use alone. Never Use Alone line: {NEVER_USE_ALONE}.</T>
          <T>• Emergency: 911. Crisis line: call or text 988.</T>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Btn kind="ghost" mini label="Call Never Use Alone" onPress={() => dial(NEVER_USE_ALONE.replace(/-/g, ''))} style={{ marginTop: 8 }} />
            <Btn kind="ghost" mini label="Call 911" onPress={() => dial('911')} style={{ marginTop: 8 }} />
          </View>
          {next('Next: who I call')}
        </>
      ) : null}
      {step === 1 ? (
        <>
          <SheetTitle kicker="At your first sober moment" title={who ? `Call ${who.n}` : 'Call someone you trust'} />
          <T>
            {who
              ? `Your Contract says you call ${who.n} at your first sober moment, not while you're under the influence. You don't have to explain it well. "I used" is enough.`
              : `Call someone you trust at your first sober moment, not while you're under the influence. "I used" is enough. Name this person in your Contract (Plan tab) so they're here next time.`}
          </T>
          <Small style={{ marginTop: 6 }}>If you're in danger now, don't wait: call 911, or call or text 988.</Small>
          {who ? <Btn kind="ind" label={who.phone ? `Call ${who.n}` : `I called ${who.n}`} onPress={() => A.logCall(who.id, !!who.phone, true)} /> : null}
          {next('Next: this week')}
        </>
      ) : null}
      {step === 2 ? (
        <>
          <SheetTitle kicker="This week" title="Step up care" />
          {s.contract.stepUp.trim() ? (
            <>
              <T>Your Contract says:</T>
              <Quote size={17} style={{ marginTop: 6 }}>{s.contract.stepUp}</Quote>
              <Small style={{ marginTop: 6 }}>Call your provider or program today to set it up.</Small>
            </>
          ) : (
            <T>Talk to your counselor, doctor or program this week about more support: more meetings, outpatient or intensive outpatient care. You can write your plan for this into your Contract on the Plan tab.</T>
          )}
          {next('Next: the next 72 hours')}
        </>
      ) : null}
      {step === 3 ? (
        <>
          <SheetTitle kicker="The next 72 hours" title="Your date resets. What you built stays." />
          <Small>Tonight: don't be alone. Tomorrow: a meeting or your next session. Day 3: check in with someone in your Seven.</Small>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
            <Card style={{ flex: 1 }}>
              <H3>Stays yours</H3>
              <Small muted={false}>{pl(D.totalBricks(s), 'brick')}{'\n'}{pl(Object.keys(s.opened).length, 'opened letter')}{'\n'}Got through obsessive thoughts {pl(s.ridden, 'time')}{'\n'}{pl(s.sent.length, 'note')} sent{'\n'}Every medal earned</Small>
            </Card>
            <Card style={{ flex: 1 }}>
              <H3>Starts again</H3>
              <Small muted={false}>Day count, from tomorrow{'\n'}{lvl > 1 ? `Level to 1, back to ${lvl} after 3 kept days` : 'Level stays at 1'}{'\n'}{nl ? `${nl.f}'s letter waits for day ${nl.d}` : 'Sealed letters wait'}{'\n'}Ladder rungs pause 2 weeks</Small>
            </Card>
          </View>
          <Btn
            kind="pri"
            label="Reset my date honestly"
            testID="rtu-confirm"
            onPress={() => {
              if (s.days[today]?.lapse) { toast('Today is already recorded.'); setDone(true); return; }
              A.returnToUse();
              setDone(true);
            }}
          />
          <Small style={{ marginTop: 8 }}>Your new date will be {fmtLong(addDays(today, 1))}.</Small>
        </>
      ) : null}
    </Sheet>
  );
}
