import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Sheet, SheetTitle } from '../components/Overlays';
import { B, Btn, Card, Check, Field, Small, T } from '../components/ui';
import { COACH_FIELDS, fieldLabel } from '../domain/share';
import { syncCoachNow } from '../lib/coach';
import { shareText } from '../lib/share';
import { useLoaded } from '../lib/store';
import { supabase } from '../lib/supabase';
import { C, F } from '../lib/theme';
import { PlusSheet, usePlusActive } from './Plus';

/**
 * A sponsor or coach view, as a Contract term: the person invites someone with a private link, and chooses what they
 * see, day by day, for the last 30 days. Sharing more takes effect now; sharing less, or ending it, waits 72 hours
 * (the same rule as every Contract term). Part of Year One Plus.
 */
export type CoachLink = { id: string; label: string; accepted: boolean; coach_email?: string | null; fields: string[]; pending_fields: string[] | null; pending_at: string | null; ends_at: string | null };
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const DEFAULT = ['checkins', 'kept', 'meetings', 'plan'];

function useCoaches() {
  const [list, setList] = useState<CoachLink[] | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase.rpc('my_coaches');
    setList((data as CoachLink[]) || []);
  }, []);
  useEffect(() => { load(); }, [load]);
  return { list, setList, load };
}

/** In the Contract, on the Plan tab. */
export function CoachTerm() {
  const { openSheet } = useLoaded();
  const active = usePlusActive();
  const { list, load } = useCoaches();
  return (
    <View testID="coach-term">
      <B>My sponsor or coach sees</B>
      {list?.length ? list.map((c) => (
        <View key={c.id} style={{ marginTop: 6 }}>
          <Small muted={false} style={{ fontFamily: F.semibold }}>{c.label}{c.accepted ? '' : ' · invite not opened yet'}</Small>
          {c.accepted && c.coach_email ? <Small>Signed in as {c.coach_email}. Not who you meant? End sharing.</Small> : null}
          <Small>{c.fields.length ? c.fields.map(fieldLabel).join(', ') : 'Nothing yet'}{c.pending_at ? ` · changing ${when(c.pending_at)}` : ''}{c.ends_at ? ` · ends ${when(c.ends_at)}` : ''}</Small>
          <Btn kind="ghost" mini label="Change" style={{ marginTop: 4, alignSelf: 'flex-start' }} onPress={() => openSheet(<CoachSheet link={c} onDone={load} />)} />
        </View>
      )) : <Small>No one yet. A sponsor or coach can see the numbers you choose, never your notes, letters or anything you write.</Small>}
      <Btn kind="ghost" mini label="Invite a sponsor or coach" style={{ marginTop: 8, alignSelf: 'flex-start' }} testID="coach-invite-open"
        onPress={() => openSheet(active ? <CoachInviteSheet onDone={load} /> : <PlusSheet feature="A sponsor or coach view" />)} />
    </View>
  );
}

function Fields({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <>
      {COACH_FIELDS.map(([k, l]) => (
        <Check key={k} label={l} value={value.includes(k)} testID={`coach-f-${k}`}
          sub={k === 'returns' ? 'Only that it happened, on that day. Nothing you wrote about it.' : k === 'signs' ? 'How many of your warning signs are showing today, not which ones.' : undefined}
          onChange={(on) => onChange(on ? [...value, k] : value.filter((x) => x !== k))} />
      ))}
    </>
  );
}

export function CoachInviteSheet({ onDone }: { onDone: () => void }) {
  const { toast, closeSheet, state: s } = useLoaded();
  const [label, setLabel] = useState('');
  const [fields, setFields] = useState<string[]>(DEFAULT);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet testID="coach-invite">
      <SheetTitle kicker="Your Contract" title="Invite a sponsor or coach" />
      <Small>They'll get a private link. When they open it and sign in (a free Year One account), they see the numbers you choose for the last 30 days. Never your notes, letters, journal, or the people in your Seven.</Small>
      <Field label="Who are they to you?" placeholder="Dana, my sponsor" value={label} onChangeText={setLabel} maxLength={60} testID="coach-label" />
      <Fields value={fields} onChange={setFields} />
      <Small style={{ marginTop: 8 }}>Like every Contract term: sharing more starts now; sharing less, or ending it, waits 72 hours.</Small>
      <Btn kind="pri" label={busy ? 'One moment…' : 'Create the link'} disabled={busy || !label.trim()} testID="coach-create" onPress={async () => {
        setBusy(true);
        const { data, error } = await supabase.rpc('coach_invite', { p_label: label.trim(), p_fields: fields });
        setBusy(false);
        if (error) { toast(/at most 5/.test(error.message) ? 'Up to 5 people at a time.' : "Couldn't create the link. Try again."); return; }
        const url = `https://yearoneapp.com/app/coach?invite=${(data as { token: string }).token}`;
        const name = s.profile.name.trim() || 'me';
        const r = await shareText(`${name} invited you to see their recovery numbers in Year One (only what they chose to share). Open this private link: ${url}`);
        if (r === 'copied') toast('Link copied. Send it to them privately.');
        onDone();
        closeSheet();
      }} />
    </Sheet>
  );
}

export function CoachSheet({ link, onDone }: { link: CoachLink; onDone: () => void }) {
  const { toast, closeSheet, state, today } = useLoaded();
  const [fields, setFields] = useState<string[]>(link.pending_fields ?? link.fields);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => PromiseLike<{ error: unknown }>, msg: string) => {
    setBusy(true);
    const { error } = await fn();
    setBusy(false);
    if (error) { toast("Couldn't change that right now."); return; }
    toast(msg);
    onDone();
    syncCoachNow(state, today);
    closeSheet();
  };
  const less = link.fields.some((f) => !fields.includes(f));
  return (
    <Sheet testID="coach-sheet">
      <SheetTitle kicker="Your Contract" title={link.label} />
      {link.accepted && link.coach_email ? <Small>Connected as {link.coach_email}.</Small> : null}
      {link.ends_at ? <Card style={{ borderWidth: 2, borderColor: C.bronze }}><B>Sharing ends {when(link.ends_at)}</B><Small>You can keep it as it was until then.</Small></Card> : null}
      {link.pending_at ? <Card style={{ borderWidth: 2, borderColor: C.bronze }}><B>A change is waiting</B><Small>From {when(link.pending_at)}: {(link.pending_fields ?? []).map(fieldLabel).join(', ') || 'nothing'}.</Small></Card> : null}
      <Fields value={fields} onChange={setFields} />
      <Small style={{ marginTop: 6 }}>{less ? 'Sharing less waits 72 hours, then it changes. You can keep it as it was until then.' : 'Sharing more starts now.'}</Small>
      <Btn kind="pri" label="Save" disabled={busy} testID="coach-save" onPress={() => run(() => supabase.rpc('coach_set_fields', { p_id: link.id, p_fields: fields }), less ? 'Saved. It changes in 72 hours.' : 'Saved.')} />
      {link.pending_at || link.ends_at ? <Btn kind="ghost" label="Keep it as it was" disabled={busy} onPress={() => run(() => supabase.rpc('coach_cancel', { p_id: link.id }), 'Kept as it was.')} /> : null}
      {!link.ends_at ? (
        <Btn kind="ghost" label={link.accepted ? 'End sharing (after 72 hours)' : 'Withdraw the invite'} disabled={busy} testID="coach-end"
          onPress={() => run(() => supabase.rpc('coach_end', { p_id: link.id }), link.accepted ? `Sharing with ${link.label} ends in 72 hours.` : 'Invite withdrawn.')} />
      ) : null}
      <T style={{ marginTop: 10, fontSize: 14, color: C.soft }}>If you're ever unsafe because of who can see this, delete your account from Profile: it removes everything at once.</T>
    </Sheet>
  );
}
