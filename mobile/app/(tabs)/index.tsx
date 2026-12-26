import { useRouter } from 'expo-router';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MedalIcon } from '../../src/components/Medal';
import { Bar, Btn, Card, H2, H3, LinkBtn, Quote, Row, Screen, Small } from '../../src/components/ui';
import { WALL, Wall } from '../../src/components/Wall';
import { addDays, diffDays, fmtLong, pl } from '../../src/domain/dates';
import { BEAT, MEDALS, MS } from '../../src/domain/milestones';
import { due, isDone, weekStart, weekStats } from '../../src/domain/plan';
import { DidYouGoSheet, UnansweredCard } from '../../src/sheets/Aftercare';
import { BuilderCard } from '../../src/sheets/Builder';
import { CapitalCard, LifeCard } from '../../src/sheets/Growth';
import * as D from '../../src/domain/state';
import { useActions } from '../../src/lib/actions';
import { useLoaded } from '../../src/lib/store';
import { supabase } from '../../src/lib/supabase';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, shadow } from '../../src/lib/theme';
import { LetterSheet } from '../../src/sheets/Letters';
import { JoinProgramSheet, pendingProgram } from '../../src/sheets/Program';
import { AlumniSheet, useAlumniSummary } from '../../src/sheets/Alumni';
import { useOrg } from '../../src/lib/org';
import { useBrand } from '../../src/lib/brand';
import { ProfileSheet } from '../../src/sheets/Settings';
import { PersonSheet } from '../../src/sheets/People';
import { ReturnToUseSheet, RideItOutSheet, SupportSheet } from '../../src/sheets/Support';
import { RefillCard, ReviewCard, WarningCard } from '../../src/sheets/Weekly';

function Level({ level, prior, run }: { level: number; prior: number; run: number }) {
  return (
    <View style={{ alignItems: 'flex-end' }} accessible accessibilityLabel={`Level ${level} of 10${prior ? `. Level ${prior} returns in ${pl(3 - run, 'kept day')}` : ''}`}>
      <Text style={{ fontFamily: F.bold, fontSize: 20, color: '#fff' }}>Level {level}</Text>
      <Text style={st.heroSub}>of 10</Text>
      <View style={{ flexDirection: 'row', gap: 3, marginTop: 4 }}>
        {Array.from({ length: 10 }, (_, k) => <View key={k} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: k < level ? C.gold : 'rgba(255,255,255,.22)' }} />)}
      </View>
      {prior ? <Text style={[st.heroSub, { textAlign: 'right', marginTop: 6 }]}>Level {prior} returns{'\n'}in {pl(3 - run, 'kept day')}</Text> : null}
    </View>
  );
}

export default function Today() {
  const app = useLoaded();
  const { state: s, today, server, openSheet, celebrate, toast, setState, sync } = app;
  const brand = useBrand();
  const { org } = useOrg();
  const alumni = useAlumniSummary(!!org);
  useFocusEffect(useCallback(() => { alumni.refresh(); }, [alumni.refresh]));
  const nextEvent = alumni.home?.events.find((e) => !e.cancelled && Date.parse(e.starts_at) > Date.now() && Date.parse(e.starts_at) - Date.now() < 7 * 864e5);
  const freshPost = alumni.home?.posts.find((p) => Date.now() - Date.parse(p.created_at) < 3 * 864e5);
  // A program code typed during onboarding: offer to join now that the app is set up.
  useEffect(() => {
    if (!pendingProgram.code) return;
    const code = pendingProgram.code;
    pendingProgram.code = null;
    openSheet(<JoinProgramSheet code={code} />);
  }, [openSheet]);
  const A = useActions();
  const router = useRouter();
  const ds = D.daysSoberOn(s, today);
  const d = s.days[today] || {};
  const yearDay = addDays(s.soberDate, 364);
  const nxm = MS.concat(s.beat ? [s.beat] : []).sort((a, b) => a - b).find((m) => m > ds);
  const letters = D.allLetters(s, server.letters);
  const nxl = letters.find((l) => l.d === nxm && !s.opened[l.id]);
  const lr = D.letterReady(s, server.letters, today);
  const items = due(s, today);
  const log = s.plog[today] || {};
  const ws = weekStats(s, weekStart(s, today), today);
  const done = items.filter((it) => isDone(log[it.key])).length;
  const anyDay = new Set(s.plan.svc.filter((x) => x.day === -1).map((x) => x.id));
  const fp = D.fwdPending(s, today);
  const storm = s.storms
    .filter((x) => { const g = diffDays(today, x.date); return g >= 0 && g <= 14 && !x.p.trim(); })
    .sort((a, b) => diffDays(b.date, a.date))[0];
  const who = D.sevenNext(s);
  const last = s.draws[0];
  const kept = !!s.kept[today];
  // For admins and moderators: reported notes and notes waiting for review are escalated here.
  const [waiting, setWaiting] = useState<{ reports_open: number; notes_pending: number } | null>(null);
  useFocusEffect(useCallback(() => {
    let live = true;
    supabase.rpc('is_moderator').then(async ({ data }) => {
      if (!data) return;
      const r = await supabase.functions.invoke('admin', { body: { action: 'pending' } });
      if (live && r.data) setWaiting(r.data as { reports_open: number; notes_pending: number });
    }, () => {});
    return () => { live = false; };
  }, []));
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <Screen testID="today">
        <Row>
          <Text style={st.hi} accessibilityRole="header" numberOfLines={1}>Hi, {s.profile.name}</Text>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Pressable accessibilityRole="button" onPress={() => openSheet(<SupportSheet />)} style={st.sup} testID="support-btn">
              <Text style={{ fontFamily: F.semibold, color: C.coralInk }}>Support</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={() => openSheet(<ProfileSheet />)} style={st.av} testID="profile-btn">
              <Text style={{ fontFamily: F.bold, color: '#fff', fontSize: 17 }}>{(s.profile.name.trim() || '?')[0].toUpperCase()}</Text>
            </Pressable>
          </View>
        </Row>
        <Small>{fmtLong(today)}{sync === 'offline' ? ' · saved on this phone, will sync when online' : ''}</Small>

        <View style={st.hero}>
          <LinearGradient colors={brand.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          {brand.name ? (
            <Pressable style={st.coBrand} testID="co-brand" accessibilityRole="button" accessibilityLabel={`${brand.name} alumni community${alumni.home?.unread ? `, ${alumni.home.unread} new messages` : ''}`}
              onPress={() => openSheet(<AlumniSheet start={alumni.home?.unread ? 'messages' : 'updates'} />)}>
              {brand.logoUrl ? <Image source={{ uri: brand.logoUrl }} style={st.coLogo} resizeMode="contain" accessibilityIgnoresInvertColors accessibilityLabel={`${brand.name} logo`} /> : null}
              <Text style={st.coText} numberOfLines={1}>{brand.name} alumni</Text>
              {alumni.home?.unread ? <View style={st.coDot}><Text style={st.coDotT}>{alumni.home.unread}</Text></View> : null}
            </Pressable>
          ) : null}
          {/* Soft glows for depth */}
          <View pointerEvents="none" style={[st.glow, { backgroundColor: 'rgba(255,106,77,.35)', right: -60, top: -70 }]} />
          <View pointerEvents="none" style={[st.glow, { backgroundColor: 'rgba(255,207,90,.18)', left: -80, bottom: -110, width: 220, height: 220 }]} />
          <Row style={{ alignItems: 'flex-start' }}>
            <View>
              <Text style={st.big} testID="days">{ds}</Text>
              <Text style={{ fontFamily: F.semibold, color: '#fff', fontSize: 16 }}>{ds === 1 ? 'day' : 'days'} sober</Text>
            </View>
            <Level level={s.level} prior={s.prior} run={s.run} />
          </Row>
          <Bar pct={(Math.min(ds, 365) / 365) * 100} track="rgba(255,255,255,.18)" />
          <Text style={[st.heroSub, { marginTop: 8 }]}>
            {ds >= 365 ? `Year One reached on ${fmtLong(yearDay)}` : ds ? `${ds} of 365 · Year One on ${fmtLong(yearDay)}` : 'Your new date starts tomorrow. Everything you built is still yours.'}
            {nxm && ds ? `\nNext milestone: day ${nxm}${nxm === s.beat ? ', farther than last time,' : ''} in ${pl(nxm - ds, 'day')}${nxl ? ` · ${nxl.self ? 'a letter from you' : `${nxl.f}'s letter`}` : ''}` : ''}
          </Text>
        </View>

        {waiting && (waiting.reports_open || waiting.notes_pending) ? (
          <Card style={{ borderWidth: 2, borderColor: C.coral }} testID="admin-waiting">
            <H3>Waiting for you</H3>
            <Small muted={false}>
              {[waiting.reports_open ? `${pl(waiting.reports_open, 'reported note')} (hidden until you decide)` : '', waiting.notes_pending ? `${pl(waiting.notes_pending, 'note')} to review` : ''].filter(Boolean).join(' · ')}
            </Small>
            <Btn kind="ind" label="Open the admin portal" onPress={() => router.push('/admin')} />
          </Card>
        ) : null}

        {!d.in && !d.lapse && ds > 0 ? (
          <Card testID="checkin-card" style={{ backgroundColor: C.mintTint }}>
            <H3>Daily check-in</H3>
            <Small>Sober today? Every honest yes lays a brick.</Small>
            <Btn kind="ind" label="Sober today. Lay my brick" onPress={A.checkIn} testID="checkin" />
          </Card>
        ) : null}

        <Card>
          <Row style={{ alignItems: 'baseline' }}>
            <H3>Today's plan</H3>
            <Small>{done} of {items.length} done · week {ws.score}%</Small>
          </Row>
          {items.length ? items.map((it) => {
            const on = isDone(log[it.key]);
            const ans = it.appt ? (log[it.key] === 1 ? 'Went' : log[it.key] === 2 ? 'Moved or cancelled' : log[it.key] === 0 ? "Didn't go" : '') : '';
            return (
              <Pressable key={it.key} accessibilityRole={it.appt ? 'button' : 'checkbox'} accessibilityState={it.appt ? undefined : { checked: on }}
                accessibilityHint={it.appt ? 'Answer: did you go?' : undefined}
                onPress={() => (it.appt ? openSheet(<DidYouGoSheet date={today} id={it.key} />) : A.togglePlan(it.key))} style={st.pi} testID={`pi-${it.key}`}>
                <View style={[st.ck, on && st.ckOn]}>{on ? <View style={st.tick} /> : null}</View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: F.semibold, fontSize: 13, color: C.coralInk }}>{it.kind}</Text>
                  <Text style={{ fontFamily: F.semibold, fontSize: 16, color: on ? C.soft : C.ink }}>{it.label}</Text>
                  {it.sub ? <Small>{it.sub}</Small> : null}
                  {ans ? <Small muted={false} style={{ fontFamily: F.semibold, color: C.coralInk }}>{ans}</Small> : it.appt ? <Small>Tap after: did you go?</Small> : null}
                  {!on && anyDay.has(it.key) ? <Small>Any day this week. Today is kept without it.</Small> : null}
                </View>
              </Pressable>
            );
          }) : <Small style={{ marginTop: 6 }}>Nothing scheduled today. Build your plan on the Plan tab: meetings, sessions, medication and service.</Small>}
          <Row style={{ borderTopWidth: 1, borderTopColor: C.line, marginTop: 6 }}>
            <LinkBtn label="+ I went to a meeting" testID="xmeet" onPress={() => {
              const n = D.logExtraMeeting(s, today);
              setState(n);
              const w = weekStats(n, weekStart(n, today), today);
              toast(`Meeting logged: ${w.meet[0]} of ${w.meet[1]} this week.`);
            }} />
            <LinkBtn label="My plan" onPress={() => router.navigate('/(tabs)/plan')} />
          </Row>
          {log.xm ? <LinkBtn label={`Undo an extra meeting (${log.xm} today)`} onPress={() => setState(D.undoExtraMeeting(s, today))} /> : null}
          <Small>Meetings this week: {ws.meet[0]} of {ws.meet[1]} · In person: {ws.inp[0]} of {ws.inp[1]}</Small>
          <Small muted={false} style={{ marginTop: 8, fontFamily: F.semibold, color: kept ? C.coralInk : C.ink }} testID="kept-line">
            {d.lapse ? "Today is recorded as a return to use. Tomorrow is day 1, and what you built is still here."
              : kept ? 'Today is kept. Your postcard is in Rewards.' : "Check in and finish today's plan to keep the day and earn a postcard."}
          </Small>
        </Card>

        {org && (nextEvent || freshPost || alumni.home?.unread) ? (
          <Card testID="alumni-card">
            <H3>{brand.name || org.short_name || org.name} alumni</H3>
            {alumni.home?.unread ? <Small muted={false}>{alumni.home.unread} new message{alumni.home.unread === 1 ? '' : 's'} from the alumni team</Small> : null}
            {nextEvent ? <Small muted={false}>{nextEvent.title}, {new Date(nextEvent.starts_at).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}{nextEvent.my_rsvp === 'going' ? " · you're going" : ''}</Small> : null}
            {freshPost ? <Small muted={false}>New: {freshPost.title}</Small> : null}
            <Btn kind="ghost" mini label="Open" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => openSheet(<AlumniSheet start={alumni.home?.unread ? 'messages' : nextEvent ? 'events' : 'updates'} />)} />
          </Card>
        ) : null}
        <UnansweredCard />
        <BuilderCard today />
        <CapitalCard />
        <LifeCard />
        <RefillCard />
        <WarningCard />
        <ReviewCard />

        {lr ? (
          <Card>
            <H3>A sealed letter is ready</H3>
            <Small>From {lr.f}, for day {lr.d}.</Small>
            <Btn kind="pri" label="Open it" onPress={() => openSheet(<LetterSheet id={lr.id} />)} testID="open-letter" />
          </Card>
        ) : null}

        <H2>Proof wall</H2>
        <Small>Built from the ground up, one brick a day. {pl(D.runBricks(s, today), 'brick')} so far, and none of them ever come down.</Small>
        {s.beat ? (
          <Small muted={false} style={{ color: C.coralInk, fontFamily: F.semibold, marginTop: 4 }}>
            {ds >= s.beat ? `You've gone farther than last time: day ${s.beat} reached.` : `Your last stretch was ${pl(s.beat - 1, 'day')}. Day ${s.beat} is marked: one day farther.`}
          </Small>
        ) : null}
        <Wall s={s} today={today} />
        <View style={st.key}>
          {([
            [{ backgroundColor: WALL.brick, borderTopWidth: 1, borderTopColor: WALL.brickHi }, 'Sober day'],
            [{ backgroundColor: '#d9a441', borderTopWidth: 1, borderTopColor: '#ffe08a' }, 'Milestone'],
            ...(s.beat ? [[{ backgroundColor: BEAT.b }, 'Farther than last time']] : []),
            [{ backgroundColor: WALL.missed }, 'Not checked in'],
            [{ borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' }, 'Still to build'],
          ] as [object, string][]).map(([sw, l]) => (
            <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ backgroundColor: WALL.panel, padding: 2, borderRadius: 3 }}>
                <View style={[{ width: 16, height: 10, borderRadius: 1 }, sw]} />
              </View>
              <Small>{l}</Small>
            </View>
          ))}
        </View>

        <H2>Milestones</H2>
        <Small>Each one sets a metal plate into your wall, for good. Tap one you've earned to celebrate again.</Small>
        <View style={{ flexDirection: 'row', marginTop: 12 }}>
          {MEDALS.map((M) => {
            const got = D.medalEarned(s, M.m);
            const before = D.medalEarnedBefore(s, M.m);
            return (
              <Pressable
                key={M.m}
                accessibilityRole="button"
                accessibilityLabel={`${M.n}, ${M.lbl}${got ? ', earned' : before ? ', earned before' : `, in ${pl(M.m - ds, 'day')}`}`}
                onPress={() => (got || before ? celebrate(M.m) : toast(`${M.lbl}: ${pl(M.m - ds, 'day')} to go.`))}
                style={{ flex: 1, alignItems: 'center', gap: 4, minHeight: 44 }}
              >
                <MedalIcon M={M} size={48} dim={!got && !before} />
                <Small muted={!got && !before} style={got || before ? { fontFamily: F.semibold } : undefined}>{M.lbl}</Small>
              </Pressable>
            );
          })}
        </View>

        {fp ? (
          <Card>
            <H3>Day {fp}: pass it on</H3>
            <Small>Send one line to someone in their first week.</Small>
            <Btn kind="ind" label="Write it" onPress={() => router.navigate({ pathname: '/(tabs)/rewards', params: { sub: 'forward' } })} />
          </Card>
        ) : null}
        {storm ? (
          <Card>
            <H3>{storm.n} {storm.date === today ? 'is today' : `in ${pl(diffDays(today, storm.date), 'day')}`}</H3>
            <Small>No plan written yet. Write it while it's calm.</Small>
            <Btn kind="ind" label="Plan for it" onPress={() => router.navigate('/(tabs)/year')} />
          </Card>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <Card style={{ flex: 1, marginTop: 0, backgroundColor: C.violetTint }}>
            <Text style={[st.big, { fontSize: 40, lineHeight: 44, color: C.violet }]}>{s.ridden}</Text>
            <Small>times you got through obsessive thoughts, not alone</Small>
          </Card>
          <Card style={{ flex: 1, marginTop: 0, backgroundColor: C.goldTint }}>
            <Small>Today's call</Small>
            {who ? (
              <Pressable accessibilityRole="button" onPress={() => router.navigate('/(tabs)/seven')}>
                <Text style={{ fontFamily: F.heavy, fontSize: 20, color: C.ink }}>{who.n}</Text>
                <Small>{who.last ? (who.last === today ? 'Today' : `Last talk ${pl(diffDays(who.last, today), 'day')} ago`) : 'No call logged yet'}</Small>
              </Pressable>
            ) : (
              <LinkBtn label="Add your Seven" onPress={() => openSheet(<PersonSheet />)} />
            )}
          </Card>
        </View>

        {last ? (
          <Card>
            <Small>Latest postcard · {last.f}</Small>
            <Quote size={17} style={{ marginTop: 6 }}>{last.x.length > 110 ? `${last.x.slice(0, 110)}…` : last.x}</Quote>
            <Btn kind="ghost" label="See all postcards" onPress={() => router.navigate('/(tabs)/rewards')} />
          </Card>
        ) : null}

        <Card outline>
          <H3>Support, any time</H3>
          <Small>Obsessive thoughts about returning to use pass, and you don't have to face them alone.</Small>
          <Btn kind="ind" label="I'm having obsessive thoughts about using" onPress={() => openSheet(<RideItOutSheet />)} testID="ride-today" />
          <LinkBtn label="I used. Help me reset honestly." onPress={() => openSheet(<ReturnToUseSheet />)} testID="used-today" />
          <Small>Crisis: call or text 988 · Emergency: 911</Small>
        </Card>
      </Screen>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  coBrand: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10, alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.14)', paddingVertical: 5, paddingHorizontal: 8, borderRadius: 12 },
  coLogo: { width: 26, height: 26, borderRadius: 6, backgroundColor: '#fff' },
  coDot: { minWidth: 18, height: 18, borderRadius: 9, backgroundColor: C.coral, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  coDotT: { fontFamily: F.bold, fontSize: 11, color: '#1b0c06' },
  coText: { fontFamily: F.bold, color: '#fff', fontSize: 13, maxWidth: 220 },
  hi: { fontFamily: F.heavy, fontSize: 28, color: C.ink, flexShrink: 1, marginTop: 8 },
  sup: { borderRadius: 999, paddingHorizontal: 16, minHeight: 44, justifyContent: 'center', borderWidth: 1.5, borderColor: C.coral, backgroundColor: C.paper },
  av: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.violet, alignItems: 'center', justifyContent: 'center' },
  hero: { backgroundColor: C.indigo, borderRadius: 28, padding: 20, marginTop: 12, overflow: 'hidden', ...shadow },
  glow: { position: 'absolute', width: 200, height: 200, borderRadius: 100, ...(Platform.OS === 'web' ? { filter: 'blur(40px)' } : {}) } as object,
  big: { fontFamily: F.heavy, fontSize: 80, lineHeight: 80, color: '#fff', letterSpacing: -3, fontVariant: ['tabular-nums'] },
  heroSub: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.heroSub },
  pi: { flexDirection: 'row', gap: 12, alignItems: 'center', borderTopWidth: 1, borderTopColor: C.line, paddingVertical: 10, minHeight: 54, marginTop: 4 },
  ck: { width: 28, height: 28, borderRadius: 9, borderWidth: 2, borderColor: '#b9b6d8', alignItems: 'center', justifyContent: 'center' },
  ckOn: { backgroundColor: C.violet, borderColor: C.violet },
  tick: { width: 12, height: 7, borderLeftWidth: 3, borderBottomWidth: 3, borderColor: '#fff', transform: [{ translateY: -2 }, { rotate: '-45deg' }] },
  key: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10 },
});
