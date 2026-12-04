import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { shareText } from '../lib/share';
import { Sheet, SheetTitle } from '../components/Overlays';
import { Btn, Choice, Field, Quote, Small, T } from '../components/ui';
import { MEDALS } from '../domain/milestones';
import * as D from '../domain/state';
import { addContributor, inviteMessage, newInviteLink, turnOffLink, type Ask, type Contributor } from '../lib/remote';
import { useLoaded } from '../lib/store';

/** Add or edit someone in the Seven. */
export function PersonSheet({ id }: { id?: string }) {
  const { state: s, setState, closeSheet, toast } = useLoaded();
  const p = s.seven.find((x) => x.id === id);
  const [n, setN] = useState(p?.n || '');
  const [r, setR] = useState(p?.r || '');
  const [phone, setPhone] = useState(p?.phone || '');
  const onContract = !!p && (s.contract.call === p.id || s.pend.call?.v === p.id);
  return (
    <Sheet testID="person">
      <SheetTitle kicker="Your Seven" title={p ? `Edit ${p.n}` : 'Add someone you would call'} />
      <Small>A sponsor, a coach, family, a friend from a meeting. Practise calling on good days so it's easy on a hard one.</Small>
      <Field label="Name" value={n} onChangeText={setN} maxLength={40} testID="person-n" />
      <Field label="Who they are to you (optional)" placeholder="sponsor" value={r} onChangeText={setR} maxLength={40} testID="person-r" />
      <Field label="Phone (optional, so you can call from here)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={20} autoComplete="tel" />
      <Small style={{ marginTop: 4 }}>Stays on your account. Year One never calls or texts them.</Small>
      <Btn
        kind="pri"
        label="Save"
        testID="person-save"
        onPress={() => {
          if (!n.trim()) { toast('Add their name.'); return; }
          if (!p && s.seven.length >= 7) { toast('Your Seven is full. Remove someone first.'); return; }
          setState(D.update(s, (x) => {
            if (p) Object.assign(x.seven.find((q) => q.id === p.id)!, { n: n.trim(), r: r.trim(), phone: phone.trim() });
            else x.seven.push({ id: D.uid('p'), n: n.trim(), r: r.trim(), phone: phone.trim(), last: null });
          }));
          closeSheet();
        }}
      />
      {p ? (
        <Btn
          kind="ghost"
          label={`Remove ${p.n}`}
          onPress={() => {
            if (onContract) { toast(`${p.n} is the person you call in your Contract. Change that first, on the Plan tab.`); return; }
            setState(D.update(s, (x) => { x.seven = x.seven.filter((q) => q.id !== p.id); }));
            closeSheet();
          }}
        />
      ) : null}
    </Sheet>
  );
}

const ASKS: [Ask, string][] = [['any', 'Let them choose'], ['postcard', 'Encouragement'], ['milestone', 'A milestone letter'], ['hard', 'For hard moments']];

/** Invite someone to send postcards, milestone letters or messages for hard moments. No account needed for them. */
export function InviteSheet({ contributor }: { contributor?: Contributor }) {
  const { state: s, today, toast, replaceSheet, refreshServer } = useLoaded();
  const ds = D.daysSoberOn(s, today);
  const ahead = MEDALS.filter((M) => M.m > ds);
  const [n, setN] = useState(contributor?.name || '');
  const [r, setR] = useState(contributor?.relationship || '');
  const [ask, setAsk] = useState<Ask>('any');
  const [m, setM] = useState<number>(ahead[0]?.m || 365);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  return (
    <Sheet testID="invite">
      <SheetTitle kicker={contributor ? 'New link' : 'Invite someone'} title={contributor ? `A new link for ${contributor.name}` : 'Who would you like to hear from?'} />
      {contributor ? null : (
        <>
          <Field label="First name" placeholder="Aunt Rosa" value={n} onChangeText={setN} maxLength={40} testID="iv-name" />
          <Field label="Relationship" placeholder="aunt" value={r} onChangeText={setR} maxLength={40} />
        </>
      )}
      <Choice label="What to ask for" options={ASKS} value={ask} onChange={setAsk} />
      {ask === 'milestone' && ahead.length ? (
        <Choice label="Which milestone" options={ahead.map((M) => [M.m, M.lbl] as [number, string])} value={m} onChange={setM} />
      ) : null}
      <Btn
        kind="pri"
        disabled={busy}
        label={busy ? 'Making the link…' : 'Create invite link'}
        testID="iv-create"
        onPress={async () => {
          if (!contributor && !n.trim()) { toast('Add their first name.'); return; }
          setBusy(true);
          try {
            const id = contributor ? contributor.id : await addContributor(n, r);
            const link = await newInviteLink(id, ask, ask === 'milestone' ? m : undefined);
            const msg = inviteMessage({ to: contributor?.name || n.trim(), from: s.profile.name.trim() || 'me', ask, milestoneLabel: MEDALS.find((M) => M.m === m)?.lbl, link });
            refreshServer();
            if (!mounted.current) { toast(`Invite for ${contributor?.name || n.trim()} is ready. Find them under your people.`); return; }
            replaceSheet(<InviteReadySheet name={contributor?.name || n.trim()} message={msg} />);
          } catch (e) {
            toast(e instanceof Error && e.message ? e.message : "Couldn't make the link. Check your connection.");
          } finally {
            if (mounted.current) setBusy(false);
          }
        }}
      />
    </Sheet>
  );
}

function InviteReadySheet({ name, message }: { name: string; message: string }) {
  const { toast } = useLoaded();
  return (
    <Sheet testID="invite-ready">
      <SheetTitle kicker="Invite ready" title={`Send this to ${name}`} />
      <Small>By text, email or however you usually talk. The link is private to {name}, lasts 60 days, and you can turn it off any time.</Small>
      <View style={{ marginTop: 10, padding: 12, borderRadius: 12, borderWidth: 1.5, borderColor: '#e0dff0' }}>
        <T selectable testID="invite-text">{message}</T>
      </View>
      <Btn kind="pri" label="Send it" onPress={() => shareText(message).then((r) => { if (r === 'copied') toast('Invite copied. Paste it into a text or email.'); else if (r === 'failed') toast('Select the message above and copy it.'); })} />
    </Sheet>
  );
}

export function ContributorSheet({ c }: { c: Contributor }) {
  const { toast, refreshServer, closeSheet, replaceSheet } = useLoaded();
  const parts = [
    c.sent.postcard ? `${c.sent.postcard} postcard${c.sent.postcard === 1 ? '' : 's'}` : '',
    c.sent.milestone ? `${c.sent.milestone} milestone letter${c.sent.milestone === 1 ? '' : 's'}` : '',
    c.sent.hard_moment ? `${c.sent.hard_moment} for hard moments` : '',
  ].filter(Boolean);
  return (
    <Sheet>
      <SheetTitle kicker="Your people" title={c.name} />
      {c.relationship ? <Small>{c.relationship}</Small> : null}
      <Quote size={17} style={{ marginTop: 8 }}>{parts.length ? `Sent so far: ${parts.join(', ')}.` : 'Nothing sent yet.'}</Quote>
      <Small style={{ marginTop: 8 }}>
        {c.linkActive && c.linkExpires ? `Their link works until ${new Date(c.linkExpires).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}.` : 'Their link is off.'}
      </Small>
      <Btn kind="pri" label="Make a new link" onPress={() => replaceSheet(<InviteSheet contributor={c} />)} />
      {c.linkActive ? (
        <Btn
          kind="ghost"
          label="Turn off their link"
          onPress={async () => {
            try { await turnOffLink(c.id); await refreshServer(); toast(`${c.name}'s link is off. What they already sent stays.`); closeSheet(); }
            catch { toast("Couldn't turn it off. Check your connection."); }
          }}
        />
      ) : null}
    </Sheet>
  );
}
