import React, { useCallback, useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { B, Btn, Card, Choice, Field, H2, H3, Small, T } from '../components/ui';
import { DOW, parseUS, tfmt, tmin } from '../domain/dates';
import { APPT_TYPES, REPEATS } from '../domain/plan';
import { useApp } from '../lib/store';
import { supabase } from '../lib/supabase';
import { C, F } from '../lib/theme';

type Pct = number | null;
export type StaffOrgLite = { id: string; name: string; short_name: string; support_phone?: string; support_hours?: string; programs: { id: string; name: string }[] };

export type ReportExtra = {
  aftercare?: { n7: number | null; fu7: Pct; n30: number | null; fu30: Pct; engaged30: Pct; att_n: number | null; attend90: Pct };
  med_continuity?: { n: number | null; pct: Pct };
  capital?: {
    baseline: { n: number | null; mean: number | null; hi: Pct };
    answered_pct: Pct;
    at: { day: number; n: number | null; mean: number | null; hi: Pct; paired: number | null; change: number | null; improved: Pct }[];
  };
  response?: { months: { month: string; discharged: number; enrolled: number | null; pct: Pct }[]; discharged: number; enrolled: number | null; pct: Pct };
  timing?: { n: number | null; before: Pct; d30: Pct; d90: Pct; later: Pct };
  life?: { day: number; n: number | null; housing: Pct; work: Pct; er: Pct; legal: Pct; readmit: Pct }[];
};
const LIFE_AT: Record<number, string> = { 0: 'At the start', 90: '90 days', 180: '6 months', 365: '1 year' };

const pct = (v: Pct | undefined) => (v === null || v === undefined ? '—' : `${v}%`);
const num = (v: number | null | undefined) => (v === null || v === undefined ? '—' : String(v));
const CAP_DAY: Record<number, string> = { 90: '90 days', 180: '6 months', 365: '1 year' };
const monthLabel = (m: string) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

function Cell({ v, l }: { v: string; l: string }) {
  return <View style={st.cell}><Text style={st.mid}>{v}</Text><Small>{l}</Small></View>;
}

/** Aftercare follow-through, medication continuity, recovery capital and response rates. */
export function ReportExtras({ r, min }: { r: ReportExtra; min: number }) {
  const a = r.aftercare;
  const cap = r.capital;
  const resp = r.response;
  const tm = r.timing;
  return (
    <View testID="report-extras">
      <H2>Aftercare follow-through</H2>
      <Small>The measures payers and accreditors ask about after residential care, from appointments alumni put on their Year One calendar and answered "Did you go?" (treatment only: therapy, counseling, IOP, PHP, psychiatry, a medication clinic, case management or a peer coach). Self-reported, not from claims. Alumni who didn't record an appointment count as not followed up, so these numbers err low.</Small>
      {a && (a.n7 !== null || a.n30 !== null || a.att_n !== null) ? (
        <View style={st.grid}>
          <Cell v={pct(a.fu7)} l={`went to an aftercare appointment within 7 days of discharge${a.n7 !== null ? ` (of ${a.n7} enrolled by discharge)` : ''}`} />
          <Cell v={pct(a.fu30)} l={`within 30 days${a.n30 !== null ? ` (of ${a.n30})` : ''}`} />
          <Cell v={pct(a.engaged30)} l="went to 2 or more in the first 30 days" />
          <Cell v={pct(a.attend90)} l="of scheduled aftercare appointments kept, first 90 days" />
          {r.med_continuity?.n !== null && r.med_continuity?.n !== undefined ? <Cell v={pct(r.med_continuity.pct)} l={`on medication at discharge and still taking 80%+ of doses at 6 months (of ${r.med_continuity.n})`} /> : null}
        </View>
      ) : <Card><Small>Shown once at least {min} alumni who agreed to share appointments have reached each point.</Small></Card>}
      <Small style={{ marginTop: 6 }}>7- and 30-day follow-up use the same windows as the HEDIS follow-up-after-high-intensity-care measure (FUI), and medication continuity follows the 180-day idea of HEDIS POD. They're self-reported in the app, so present them as Year One measures, not HEDIS results.</Small>

      <H2>Recovery capital</H2>
      <Small>The BARC-10 (Brief Assessment of Recovery Capital; Vilsaint et al., Drug and Alcohol Dependence, 2017): ten questions about home, health, people and purpose, scored 10 to 60. Alumni take it when they join, then monthly. Programs see only totals. 47 or higher is the level the validation study linked with sustained remission.</Small>
      {cap && (cap.baseline.n !== null || cap.at.some((x) => x.n !== null)) ? (
        <Card>
          <View style={[st.tr, st.th]}>
            {['When', 'People', 'Average (10–60)', '47 or higher', 'Change from start', 'Improved'].map((h) => <Text key={h} style={[st.td, st.thT]}>{h}</Text>)}
          </View>
          <View style={st.tr}>
            <Text style={[st.td, { fontFamily: F.bold }]}>At the start</Text>
            <Text style={st.td}>{num(cap.baseline.n)}</Text>
            <Text style={st.td}>{num(cap.baseline.mean)}</Text>
            <Text style={st.td}>{pct(cap.baseline.hi)}</Text>
            <Text style={st.td}>—</Text>
            <Text style={st.td}>—</Text>
          </View>
          {cap.at.map((x) => (
            <View key={x.day} style={st.tr}>
              <Text style={[st.td, { fontFamily: F.bold }]}>{CAP_DAY[x.day]}</Text>
              {x.n === null ? <Text style={[st.td, { flex: 5, color: C.soft }]}>Not shown: fewer than {min} people yet</Text> : (
                <>
                  <Text style={st.td}>{num(x.n)}</Text>
                  <Text style={st.td}>{num(x.mean)}</Text>
                  <Text style={st.td}>{pct(x.hi)}</Text>
                  <Text style={[st.td, { fontFamily: F.bold }]}>{x.change === null ? '—' : `${x.change > 0 ? '+' : ''}${x.change}`}</Text>
                  <Text style={st.td}>{pct(x.improved)}</Text>
                </>
              )}
            </View>
          ))}
          <Small style={{ marginTop: 8 }}>"At the start" is each person's first check up to 30 days after discharge (including during treatment). Change is for the same people at both points. {cap.answered_pct !== null ? `${cap.answered_pct}% of alumni who share it have a starting score.` : ''}</Small>
        </Card>
      ) : <Card><Small>Shown once at least {min} alumni have shared a score.</Small></Card>}

      <H2>Life outcomes</H2>
      <Small>Answered once a month by alumni who agreed to share them: housing, work or school, and the last 30 days' ER or hospital visits, legal trouble and treatment stays. Each percentage is of the people who answered that question ("Prefer not to say" is left out). Never shown by name, even for alumni who share their name with you.</Small>
      {r.life && r.life.some((x) => x.n !== null) ? (
        <Card>
          <View style={[st.tr, st.th]}>
            {['When', 'People', 'Stable housing', 'Working or in school', 'ER or hospital', 'Legal trouble', 'Back in treatment'].map((h) => <Text key={h} style={[st.td, st.thT]}>{h}</Text>)}
          </View>
          {r.life.map((x) => (
            <View key={x.day} style={st.tr} testID={`life-${x.day}`}>
              <Text style={[st.td, { fontFamily: F.bold }]}>{LIFE_AT[x.day]}</Text>
              {x.n === null ? <Text style={[st.td, { flex: 6, color: C.soft }]}>Not shown: fewer than {min} people yet</Text> : (
                <>
                  <Text style={st.td}>{num(x.n)}</Text>
                  <Text style={st.td}>{pct(x.housing)}</Text>
                  <Text style={st.td}>{pct(x.work)}</Text>
                  <Text style={st.td}>{pct(x.er)}</Text>
                  <Text style={st.td}>{pct(x.legal)}</Text>
                  <Text style={st.td}>{pct(x.readmit)}</Text>
                </>
              )}
            </View>
          ))}
          <Small style={{ marginTop: 8 }}>Stable housing: their own place or family home, or sober living. "At the start" is each person's first answers up to 30 days after discharge.</Small>
        </Card>
      ) : <Card><Small>Shown once at least {min} alumni have answered.</Small></Card>}

      <H2>Who the numbers represent</H2>
      <Card>
        <H3>Share of discharges who enrolled</H3>
        {resp && resp.months.length ? (
          <>
            <Text style={st.mid}>{pct(resp.pct)}</Text>
            <Small>{resp.enrolled !== null ? `${resp.enrolled} of ${resp.discharged} discharged` : `of ${resp.discharged} discharged (shown once ${min} or more enroll)`} in the months you entered.</Small>
            {resp.months.map((m) => <T key={m.month} style={{ marginTop: 4 }}>{monthLabel(m.month)}: {m.discharged} discharged · {m.enrolled === null ? `fewer than ${min} enrolled` : `${m.enrolled} enrolled (${pct(m.pct)})`}</T>)}
          </>
        ) : <Small>Enter how many people each program discharged each month (below, under "Discharges") to see what share enrolled. It tells funders how representative these numbers are.</Small>}
      </Card>
      {tm && tm.n !== null ? (
        <Card>
          <H3>When alumni enrolled</H3>
          <Small>Programs where phones aren't allowed usually enroll at or after discharge.</Small>
          <View style={st.grid}>
            <Cell v={pct(tm.before)} l="before or on discharge day" />
            <Cell v={pct(tm.d30)} l="in the first 30 days after" />
            <Cell v={pct(tm.d90)} l="31 to 90 days after" />
            <Cell v={pct(tm.later)} l="later" />
          </View>
        </Card>
      ) : null}
    </View>
  );
}

export function extraCsv(r: ReportExtra): (string | number)[][] {
  const rows: (string | number)[][] = [[]];
  const a = r.aftercare;
  if (a) rows.push(['Aftercare appointment within 7 days of discharge (%)', pct(a.fu7)], ['Within 30 days (%)', pct(a.fu30)], ['2 or more in first 30 days (%)', pct(a.engaged30)], ['Aftercare appointments kept, first 90 days (%)', pct(a.attend90)]);
  if (r.med_continuity) rows.push(['Still taking 80%+ of medication doses at 6 months (%)', pct(r.med_continuity.pct)]);
  if (r.capital) {
    rows.push([], ['Recovery capital (BARC-10)', 'People', 'Average', '47 or higher (%)', 'Change from start', 'Improved (%)']);
    rows.push(['At the start', num(r.capital.baseline.n), num(r.capital.baseline.mean), pct(r.capital.baseline.hi), '', '']);
    r.capital.at.forEach((x) => rows.push([CAP_DAY[x.day], num(x.n), num(x.mean), pct(x.hi), num(x.change), pct(x.improved)]));
  }
  if (r.life) {
    rows.push([], ['Life outcomes', 'People', 'Stable housing (%)', 'Working or in school (%)', 'ER or hospital, 30 days (%)', 'Legal trouble, 30 days (%)', 'Back in treatment, 30 days (%)']);
    r.life.forEach((x) => rows.push([LIFE_AT[x.day], num(x.n), pct(x.housing), pct(x.work), pct(x.er), pct(x.legal), pct(x.readmit)]));
  }
  if (r.response) rows.push([], ['Discharged (entered by staff)', r.response.discharged], ['Enrolled', num(r.response.enrolled)], ['Share enrolled (%)', pct(r.response.pct)]);
  return rows;
}

// ------------------------------------------------------------------------------------------------ outreach

type Alert = { member_id: string; first_name: string; program: string; kind: 'quiet' | 'returned'; key: number; days: number; handled: boolean; by: string; at: string | null; note: string };

/** Alumni who asked to be reached out to: quiet for a week, or a return to use reported. */
export function AlertsCard({ org, manager, sign }: { org: StaffOrgLite; manager: boolean; sign: string }) {
  const { toast } = useApp();
  const [list, setList] = useState<Alert[] | null>(null);
  const [open, setOpen] = useState<string>('');
  const [note, setNote] = useState('');
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('org_alerts', { p_org: org.id });
    setList(error ? [] : (data as Alert[]));
  }, [org.id]);
  useEffect(() => { load(); }, [load]);
  if (!list) return null;
  const open_ = list.filter((x) => !x.handled);
  return (
    <Card testID="alerts" style={open_.length ? { borderWidth: 2, borderColor: C.coral } : undefined}>
      <H3>Reach out{open_.length ? ` (${open_.length})` : ''}</H3>
      <Small>Alumni who share their name and asked you to reach out if they go quiet for a week or report a return to use. Check during your hours; it isn't an emergency service, and your center's crisis policy applies.</Small>
      {list.length ? list.map((x) => {
        const id = `${x.member_id}|${x.kind}|${x.key}`;
        return (
          <View key={id} style={st.person} testID="alert-row">
            <View style={{ flex: 1 }}>
              <B>{x.first_name} · {x.program}</B>
              <Small muted={false} style={{ color: x.handled ? C.soft : C.coralInk, fontFamily: F.semibold }}>
                {x.kind === 'returned' ? `Reported a return to use ${x.days === 0 ? 'today' : `${x.days} day${x.days === 1 ? '' : 's'} ago`}` : `No check-in for ${x.days} days`}
              </Small>
              {x.handled ? <Small>Handled by {x.by || 'staff'}{x.at ? `, ${new Date(x.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}{x.note ? `: ${x.note}` : ''}</Small> : null}
              {open === id ? (
                <>
                  <Field label="Note (optional, for your team)" value={note} onChangeText={setNote} maxLength={300} placeholder="Called, left a voicemail" />
                  <Btn kind="pri" mini label="Mark as reached out" style={{ marginTop: 8, alignSelf: 'flex-start' }} testID="alert-ack" onPress={async () => {
                    const { error } = await supabase.rpc('org_alert_ack', { p_org: org.id, p_member: x.member_id, p_kind: x.kind, p_key: x.key, p_by: sign, p_note: note });
                    if (error) { toast(/not available/.test(error.message) ? 'That alum turned this off or stopped sharing their name.' : "Couldn't save."); return; }
                    setOpen(''); setNote(''); load();
                  }} />
                </>
              ) : null}
            </View>
            {manager && !x.handled && open !== id ? <Btn kind="ghost" mini label="Handled" onPress={() => { setOpen(id); setNote(''); }} /> : null}
          </View>
        );
      }) : <Small style={{ marginTop: 8 }}>Nobody needs a call right now.</Small>}
    </Card>
  );
}

// ------------------------------------------------------------------------------------------------ plan suggestions

type Item = { id: string; program_id: string | null; kind: 'home' | 'appt' | 'svc' | 'meetings'; title: string; type: string; detail: string; rep: string | null; days: number[]; time: string; target: number | null; note: string; active: boolean };
const KIND: [Item['kind'], string][] = [['appt', 'Aftercare appointment'], ['home', 'Home group'], ['meetings', 'Meetings a week'], ['svc', 'Commitment or activity']];
const DAYS = DOW.map((d, i) => [i, d] as [number, string]);

/** Plan suggestions alumni see in the app's plan builder, to pick from and adjust. */
export function PlanLibrary({ org, manager }: { org: StaffOrgLite; manager: boolean }) {
  const { toast } = useApp();
  const [items, setItems] = useState<Item[] | null>(null);
  const blank = { program: '', kind: 'appt' as Item['kind'], title: '', type: 'IOP or group', detail: '', rep: 'weekly', day: 2, day2: 4, time: '', target: 5, note: '' };
  const [f, setF] = useState(blank);
  const load = useCallback(async () => {
    const { data } = await supabase.rpc('org_plan_items_list', { p_org: org.id });
    setItems((data as Item[]) || []);
  }, [org.id]);
  useEffect(() => { load(); }, [load]);
  const save = async () => {
    if (f.title.trim().length < 2) { toast('Give it a name.'); return; }
    const tm = f.time.trim() ? tmin(f.time.trim()) : null;
    if (f.time.trim() && tm === null) { toast('Use a time like 6:00 pm.'); return; }
    const days = f.kind === 'appt' ? (f.rep === 'weekly' ? [f.day] : f.rep === 'twice' ? [f.day, f.day2].sort() : []) : f.kind === 'home' || f.kind === 'svc' ? [f.day] : [];
    if (f.kind === 'appt' && f.rep === 'twice' && f.day === f.day2) { toast('Pick two different days.'); return; }
    const { error } = await supabase.rpc('org_plan_item_save', {
      p_org: org.id, p_id: null, p_program: f.program || null, p_kind: f.kind, p_title: f.title.trim(), p_type: f.kind === 'appt' ? f.type : '',
      p_detail: f.detail.trim(), p_rep: f.kind === 'appt' ? f.rep : null, p_days: days, p_time: tm === null ? '' : tfmt(tm),
      p_target: f.kind === 'meetings' ? f.target : null, p_note: f.note.trim(), p_active: true,
    });
    if (error) { toast("Couldn't save. Check the details."); return; }
    toast('Added. Alumni see it in "Build my plan".');
    setF(blank);
    load();
  };
  const progName = (id: string | null) => (id ? org.programs.find((p) => p.id === id)?.name ?? '' : 'All programs');
  return (
    <Card testID="plan-library">
      <Small>Alumni see these in the app under "Build my plan", next to what their stage of recovery needs (worked out from their sober date). They pick the ones that fit and adjust days and times. Sit down with them at discharge and build it together on their phone.</Small>
      {items?.length ? items.map((x) => (
        <View key={x.id} style={st.person} testID="library-item">
          <View style={{ flex: 1 }}>
            <Small style={{ color: C.coralInk, fontFamily: F.semibold }} muted={false}>{x.kind === 'appt' ? x.type : KIND.find(([k]) => k === x.kind)?.[1]} · {progName(x.program_id)}{x.active ? '' : ' · hidden'}</Small>
            <B>{x.title}</B>
            <Small>{[x.kind === 'meetings' ? `${x.target} a week` : '', x.rep ? REPEATS.find(([k]) => k === x.rep)?.[1] : '', (x.days || []).map((d) => DOW[d]).join(' and '), x.time, x.detail].filter(Boolean).join(' · ')}</Small>
            {x.note ? <Small>{x.note}</Small> : null}
          </View>
          {manager ? <Btn kind="ghost" mini label="Remove" onPress={async () => { await supabase.rpc('org_plan_item_delete', { p_org: org.id, p_id: x.id }); load(); }} /> : null}
        </View>
      )) : <Small style={{ marginTop: 8 }}>No suggestions yet.</Small>}
      {manager ? (
        <View style={{ marginTop: 12 }} testID="library-form">
          <H3>Add a suggestion</H3>
          <Choice label="For" options={[['', 'All programs'], ...org.programs.map((p) => [p.id, p.name] as [string, string])]} value={f.program} onChange={(v) => setF({ ...f, program: v })} />
          <Choice label="Kind" options={KIND} value={f.kind} onChange={(v) => setF({ ...f, kind: v })} />
          <Field label="Name" placeholder={f.kind === 'appt' ? 'Alumni IOP, evenings' : f.kind === 'home' ? 'Thursday Night Alumni Meeting' : f.kind === 'meetings' ? '90 meetings in 90 days' : 'Alumni service night'} value={f.title} onChangeText={(v) => setF({ ...f, title: v })} maxLength={60} testID="lib-title" />
          {f.kind === 'appt' ? (
            <>
              <Choice label="Type" options={APPT_TYPES.filter((t) => t !== 'Probation or parole' && t !== 'Court').map((t) => [t, t] as [string, string])} value={f.type} onChange={(v) => setF({ ...f, type: v })} />
              <Choice label="How often" options={REPEATS} value={f.rep as never} onChange={(v) => setF({ ...f, rep: v })} />
            </>
          ) : null}
          {f.kind === 'meetings' ? <Choice label="How many a week" options={[3, 4, 5, 7, 10, 14].map((n) => [n, String(n)] as [number, string])} value={f.target} onChange={(v) => setF({ ...f, target: v })} /> : null}
          {f.kind !== 'meetings' && (f.kind !== 'appt' || f.rep === 'weekly' || f.rep === 'twice') ? <Choice label={f.rep === 'twice' && f.kind === 'appt' ? 'First day' : 'Day'} options={DAYS} value={f.day} onChange={(v) => setF({ ...f, day: v })} /> : null}
          {f.kind === 'appt' && f.rep === 'twice' ? <Choice label="Second day" options={DAYS} value={f.day2} onChange={(v) => setF({ ...f, day2: v })} /> : null}
          {f.kind === 'appt' && (f.rep === 'once' || f.rep === 'biweekly' || f.rep === 'monthly') ? <Small style={{ marginTop: 6 }}>Each alum picks the date in the app.</Small> : null}
          {f.kind !== 'meetings' ? <Field label="Time (optional)" placeholder="6:00 pm" value={f.time} onChangeText={(v) => setF({ ...f, time: v })} maxLength={10} /> : null}
          {f.kind !== 'meetings' ? <Field label="Where (optional)" placeholder="Main campus, Room 2, or Online" value={f.detail} onChangeText={(v) => setF({ ...f, detail: v })} maxLength={80} /> : null}
          <Field label="Note for alumni (optional)" placeholder="Free for alumni in their first year" value={f.note} onChangeText={(v) => setF({ ...f, note: v })} maxLength={200} />
          <Btn kind="pri" label="Add suggestion" onPress={save} testID="lib-save" />
        </View>
      ) : null}
    </Card>
  );
}

// ------------------------------------------------------------------------------------------------ discharges

/** How many people each program discharged each month (for the share who enrolled). */
export function Discharges({ org, manager, onSaved }: { org: StaffOrgLite; manager: boolean; onSaved: () => void }) {
  const { toast } = useApp();
  const [rows, setRows] = useState<{ program_id: string; month: string; n: number }[]>([]);
  const [prog, setProg] = useState(org.programs[0]?.id ?? '');
  const [month, setMonth] = useState('');
  const [n, setN] = useState('');
  const load = useCallback(async () => {
    const { data } = await supabase.rpc('org_discharges_list', { p_org: org.id });
    setRows((data as typeof rows) || []);
  }, [org.id]);
  useEffect(() => { load(); }, [load]);
  return (
    <Card testID="discharges">
      <Small>Counts only, no names. Used for "Share of discharges who enrolled" in the report.</Small>
      {rows.slice(0, 24).map((r) => <T key={`${r.program_id}${r.month}`} style={{ marginTop: 4 }}>{monthLabel(r.month)} · {org.programs.find((p) => p.id === r.program_id)?.name}: {r.n}</T>)}
      {manager ? (
        <>
          <Choice label="Program" options={org.programs.map((p) => [p.id, p.name] as [string, string])} value={prog} onChange={setProg} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Field label="Month (MM/YYYY)" placeholder="03/2026" value={month} onChangeText={setMonth} maxLength={7} testID="dis-month" /></View>
            <View style={{ flex: 1 }}><Field label="People discharged" value={n} onChangeText={setN} keyboardType="number-pad" maxLength={6} testID="dis-n" /></View>
          </View>
          <Btn kind="pri" label="Save" testID="dis-save" onPress={async () => {
            const m = /^(\d{1,2})\/(\d{4})$/.exec(month.trim());
            const d = m ? parseUS(`${m[1]}/01/${m[2]}`) : null;
            const v = parseInt(n, 10);
            if (!d || !prog || !Number.isFinite(v) || v < 0) { toast('Use a month like 03/2026 and a number.'); return; }
            const { error } = await supabase.rpc('org_discharges_save', { p_org: org.id, p_program: prog, p_month: d, p_n: v });
            if (error) { toast(/bad month/.test(error.message) ? 'Use a past or current month.' : "Couldn't save."); return; }
            toast('Saved.'); setMonth(''); setN(''); load(); onSaved();
          }} />
        </>
      ) : null}
    </Card>
  );
}

// ------------------------------------------------------------------------------------------------ support line

export function SupportLine({ org, manager, onSaved }: { org: StaffOrgLite; manager: boolean; onSaved: () => void }) {
  const { toast } = useApp();
  const [phone, setPhone] = useState(org.support_phone || '');
  const [hours, setHours] = useState(org.support_hours || '');
  useEffect(() => { setPhone(org.support_phone || ''); setHours(org.support_hours || ''); }, [org.id, org.support_phone, org.support_hours]);
  return (
    <Card testID="support-line">
      <Small>Shown to every alum in the app's Support screen as "Reach {org.short_name || org.name}", including alumni who stay anonymous. 988 and 911 always show first.</Small>
      {manager ? (
        <>
          <Field label="Alumni support phone" placeholder="(555) 123-4567" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={30} testID="sl-phone" />
          <Field label="Hours (optional)" placeholder="Mon to Fri, 9 am to 5 pm Pacific" value={hours} onChangeText={setHours} maxLength={80} />
          <Btn kind="pri" label="Save" testID="sl-save" onPress={async () => {
            const { error } = await supabase.rpc('org_settings_save', { p_org: org.id, p_phone: phone, p_hours: hours });
            if (error) { toast(/bad phone/.test(error.message) ? 'Use a phone number with digits only.' : "Couldn't save."); return; }
            toast('Saved.'); onSaved();
          }} />
        </>
      ) : <T style={{ marginTop: 6 }}>{org.support_phone || 'Not set'}{org.support_hours ? ` · ${org.support_hours}` : ''}</T>}
    </Card>
  );
}

const st = StyleSheet.create({
  mid: { fontFamily: F.heavy, fontSize: 28, color: C.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  cell: { flexGrow: 1, flexBasis: 200, backgroundColor: C.paper, borderRadius: 18, padding: 14 },
  tr: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line, alignItems: 'center' },
  th: { borderBottomWidth: 2 },
  td: { flex: 1, fontFamily: F.regular, fontSize: 14, color: C.ink, paddingRight: 6 },
  thT: { fontFamily: F.bold, fontSize: 12, color: C.soft },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line },
});

// ------------------------------------------------------------------ monthly report email

const openHtml = (html: string) => {
  if (typeof window === 'undefined') return;
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.open();
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Year One report</title></head><body style="margin:24px;background:#f6f5fd">${html}</body></html>`);
  w.document.close();
};

/** The monthly outcomes email: who gets it, a preview, and past months. */
export function MonthlyReports({ org, manager }: { org: StaffOrgLite; manager: boolean }) {
  const { toast } = useApp();
  const [list, setList] = useState<string[]>([]);
  const [past, setPast] = useState<{ id: string; month: string; sent_to: number }[]>([]);
  const [email, setEmail] = useState('');
  const [ready, setReady] = useState<boolean | null>(null);
  const load = useCallback(async () => {
    const [r, a] = await Promise.all([supabase.rpc('org_recipients', { p_org: org.id }), supabase.rpc('org_archive', { p_org: org.id })]);
    setList((r.data as string[]) || []);
    setPast((a.data as typeof past) || []);
  }, [org.id]);
  useEffect(() => { load(); }, [load]);
  const set = async (e: string, on: boolean) => {
    const { error } = await supabase.rpc('org_recipient_set', { p_org: org.id, p_email: e, p_on: on });
    if (error) { toast(/at most 20/.test(error.message) ? 'Up to 20 people can get the report.' : 'Check the email address and try again.'); return false; }
    await load();
    return true;
  };
  return (
    <Card testID="monthly">
      <Small>On the 1st of each month, Year One emails your outcomes report (totals only, the same 11-person rule) to the people below, and keeps a copy here.</Small>
      {ready === false ? <Small muted={false} style={{ color: C.coralInk, marginTop: 6 }}>Email sending isn't switched on yet. Reports are still saved here each month.</Small> : null}
      {list.map((e) => (
        <View key={e} style={st.person}>
          <T style={{ flex: 1 }}>{e}</T>
          {manager ? <Btn kind="ghost" mini label="Remove" onPress={() => set(e, false)} /> : null}
        </View>
      ))}
      {!list.length ? <Small style={{ marginTop: 6 }}>No one yet.</Small> : null}
      {manager ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><Field label="Add an email" placeholder="director@yourcenter.org" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" testID="mr-email" /></View>
          <Btn kind="ind" mini label="Add" testID="mr-add" onPress={async () => { if (await set(email.trim(), true)) setEmail(''); }} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <Btn kind="ghost" mini label="Preview this month's email" testID="mr-preview" onPress={async () => {
          const { data, error } = await supabase.functions.invoke('monthly-report', { body: { action: 'preview', org_id: org.id } });
          if (error || !(data as { html?: string })?.html) { toast("Couldn't build the preview."); return; }
          setReady(!!(data as { email_ready?: boolean }).email_ready);
          openHtml((data as { html: string }).html);
        }} />
      </View>
      {past.length ? <H3 style={{ marginTop: 12 }}>Past reports</H3> : null}
      {past.map((p) => (
        <View key={p.id} style={st.person}>
          <T style={{ flex: 1 }}>{monthLabel(p.month)}{p.sent_to ? ` · emailed to ${p.sent_to}` : ' · saved'}</T>
          <Btn kind="ghost" mini label="Open" onPress={async () => { const { data } = await supabase.rpc('org_archive_get', { p_org: org.id, p_id: p.id }); if (data) openHtml(data as string); }} />
        </View>
      ))}
    </Card>
  );
}

// ------------------------------------------------------------------ event check-in QR

/** An event's check-in code as a QR to show at the door (on a screen, or printed). */
export function EventCheckin({ org, event, manager }: { org: StaffOrgLite; event: { id: string; title: string; checked_in?: number; named_checked_in?: string[]; checkin_code?: string | null }; manager: boolean }) {
  const { toast } = useApp();
  const [code, setCode] = useState<string | null>(event.checkin_code ?? null);
  const [svg, setSvg] = useState('');
  const [show, setShow] = useState(false);
  const url = code ? `https://yearoneapp.com/c/?e=${code}` : '';
  useEffect(() => {
    if (!url || !show) return;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const QR = require('qrcode') as typeof import('qrcode');
    QR.toDataURL(url, { margin: 1, width: 440, errorCorrectionLevel: 'M' }).then(setSvg, () => setSvg(''));
  }, [url, show]);
  return (
    <View style={{ marginTop: 6 }} testID="event-checkin">
      <Small muted={false}>{event.checked_in ?? 0} checked in{event.named_checked_in?.length ? ` · named: ${event.named_checked_in.join(', ')}` : ''}</Small>
      {manager ? (
        <Btn kind="ghost" mini label={show ? 'Hide check-in code' : 'Check-in code'} style={{ marginTop: 6, alignSelf: 'flex-start' }} testID="event-code" onPress={async () => {
          if (!code) {
            const { data, error } = await supabase.rpc('org_event_code', { p_org: org.id, p_event: event.id });
            if (error) { toast("Couldn't make a code."); return; }
            setCode(data as string);
          }
          setShow(!show);
        }} />
      ) : null}
      {show && code ? (
        <View style={{ marginTop: 8, alignItems: 'flex-start' }}>
          {svg ? <Image source={{ uri: svg }} style={{ width: 220, height: 220, backgroundColor: '#fff' }} accessibilityLabel={`Check-in code for ${event.title}`} testID="event-qr" /> : null}
          <Small style={{ marginTop: 6 }}>Alumni scan this with their phone camera. It works from 3 hours before the start to 8 hours after, and counts as time in person on their plan.</Small>
          <T selectable style={{ fontSize: 13, marginTop: 4 }}>{url}</T>
        </View>
      ) : null}
    </View>
  );
}
