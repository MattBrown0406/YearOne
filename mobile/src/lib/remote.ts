import { Platform } from 'react-native';
import type { DateStr } from '../domain/dates';
import { daysSoberLabel, regionLabel, type PeopleLetter } from '../domain/state';
import type { CommunityCard, PeopleCard } from '../domain/postcards';
import type { AppState, NotifPrefs, Tier } from '../domain/types';
import { tmin } from '../domain/dates';
import { recorderUrl } from './config';
import { supabase } from './supabase';

/** A message from one of the person's people, for hard moments. */
export type HardMessage = { id: string; f: string; r: string; x: string; audioPath: string | null; duration: number | null };

export type Contributor = {
  id: string;
  name: string;
  relationship: string;
  sent: { postcard: number; milestone: number; hard_moment: number };
  linkActive: boolean;
  linkExpires: string | null;
};

export type ServerData = {
  people: PeopleCard[];
  community: CommunityCard[];
  letters: PeopleLetter[];
  hard: HardMessage[];
  contributors: Contributor[];
};

export const EMPTY_SERVER: ServerData = { people: [], community: [], letters: [], hard: [], contributors: [] };

type PostcardRow = {
  id: string;
  kind: 'text' | 'audio';
  body: string | null;
  audio_path: string | null;
  duration_seconds: number | null;
  tier: Tier;
  purpose: 'postcard' | 'milestone' | 'hard_moment';
  open_at_days: number | null;
  contributor_id: string | null;
  delivered_at: string | null;
  source: 'person' | 'community' | 'program';
  sender_label: string | null;
  contributors: { display_name: string; relationship: string } | null;
};

/** Who a message is from: the family member's name, or for a treatment program, the name its staff signed with. */
const fromName = (r: PostcardRow) => (r.source === 'program' ? r.sender_label || 'Your program' : r.contributors?.display_name || 'Someone who cares about you');
const fromRel = (r: PostcardRow) => (r.source === 'program' ? 'your treatment program' : r.contributors?.relationship || '');

/** Everything that comes from other people: postcards, letters, hard-moment messages and approved Pass it on notes. */
export async function loadServerData(uid: string): Promise<ServerData> {
  // Every message from the person's people, a page at a time (a busy family can send more than one page in a year).
  const allPostcards = async () => {
    const out: unknown[] = [];
    for (let from = 0; from < 5000; from += 500) {
      const r = await supabase
        .from('postcards')
        .select('id, kind, body, audio_path, duration_seconds, tier, purpose, open_at_days, contributor_id, delivered_at, source, sender_label, contributors(display_name, relationship)')
        .eq('owner_id', uid)
        .eq('status', 'ready')
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + 499);
      if (r.error) return { data: null, error: r.error };
      out.push(...(r.data || []));
      if ((r.data || []).length < 500) break;
    }
    return { data: out, error: null };
  };
  const [pc, cn, ct, inv] = await Promise.all([
    allPostcards(),
    supabase.rpc('community_feed', { p_limit: 200 }),
    supabase.from('contributors').select('id, display_name, relationship, can_send').eq('owner_id', uid).order('created_at'),
    supabase.from('contributor_invites').select('contributor_id, expires_at, revoked_at').eq('owner_id', uid),
  ]);
  if (pc.error) throw pc.error;
  const rows = (pc.data || []) as unknown as PostcardRow[];
  const people: PeopleCard[] = [];
  const letters: PeopleLetter[] = [];
  const hard: HardMessage[] = [];
  rows.forEach((r) => {
    const base = { id: r.id, f: fromName(r), r: fromRel(r), x: r.body || '', audioPath: r.audio_path, duration: r.duration_seconds };
    if (r.purpose === 'milestone' && r.open_at_days) letters.push({ id: r.id, d: r.open_at_days, f: base.f, x: base.x, audioPath: base.audioPath, duration: base.duration });
    else if (r.purpose === 'hard_moment') hard.push(base);
    else people.push({ ...base, t: r.tier, prog: r.source === 'program' });
  });
  const community: CommunityCard[] = ((cn.data || []) as { id: string; body: string; signer: string; region: string; days_sober: number }[]).map((n) => ({
    id: n.id,
    f: n.signer,
    r: [regionLabel(n.region), daysSoberLabel(n.days_sober)].filter(Boolean).join(' · '),
    x: n.body,
  }));
  const now = Date.now();
  const contributors: Contributor[] = (ct.data || []).map((c) => {
    const mine = rows.filter((r) => r.contributor_id === c.id);
    const links = (inv.data || []).filter((i) => i.contributor_id === c.id);
    const active = links.filter((i) => !i.revoked_at && new Date(i.expires_at).getTime() > now);
    const latest = active.sort((a, b) => b.expires_at.localeCompare(a.expires_at))[0];
    return {
      id: c.id,
      name: c.display_name,
      relationship: c.relationship,
      sent: {
        postcard: mine.filter((r) => r.purpose === 'postcard').length,
        milestone: mine.filter((r) => r.purpose === 'milestone').length,
        hard_moment: mine.filter((r) => r.purpose === 'hard_moment').length,
      },
      linkActive: !!latest && c.can_send,
      linkExpires: latest ? latest.expires_at : null,
    };
  });
  return { people, community, letters, hard, contributors };
}

export async function markDelivered(id: string) {
  await supabase.from('postcards').update({ delivered_at: new Date().toISOString() }).eq('id', id).is('delivered_at', null);
}

export async function audioUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from('postcard-audio').createSignedUrl(path, 900);
  return error ? null : data.signedUrl;
}

// App state

/** The server copy and its version. Version 0 means there is no copy yet. Throws when it can't be reached. */
export async function loadRemoteState(uid: string): Promise<{ state: unknown | null; version: number }> {
  const { data, error } = await supabase.from('user_state').select('state, version').eq('owner_id', uid).maybeSingle();
  if (error) throw error;
  if (!data) return { state: null, version: 0 };
  const empty = !data.state || Object.keys(data.state as object).length === 0;
  return { state: empty ? null : data.state, version: data.version };
}

export class VersionConflict extends Error {}

/** Save on top of the version this phone last saw. Returns the new version, or throws VersionConflict. */
export async function saveRemoteState(s: AppState, base: number): Promise<number> {
  const { data, error } = await supabase.rpc('save_user_state', { p_state: s, p_base: base });
  if (error) {
    if (error.code === '40001' || /version conflict/i.test(error.message)) throw new VersionConflict('version conflict');
    throw new Error(error.message);
  }
  return data as number;
}

/** Record check-ins for recent days, so the server knows about a return to use even if the first write failed. */
export async function syncCheckins(s: AppState, days: DateStr[]) {
  const rows = days.filter((d) => s.days[d]?.in || s.days[d]?.lapse).map((d) => ({ day: d, sober: !s.days[d].lapse }));
  if (!rows.length) return;
  const { error } = await supabase.from('checkins').upsert(rows, { onConflict: 'owner_id,day' });
  if (error) throw error;
}

export async function saveProfile(uid: string, s: AppState) {
  const P = s.profile;
  const { error } = await supabase.from('profiles').upsert({
    id: uid,
    first_name: P.name.trim().slice(0, 40),
    sober_date: s.soberDate,
    recovery_path: P.path,
    takes_medication: P.meds,
    matters: P.matters,
    child_name: P.kid.trim().slice(0, 30),
    pet_name: P.pet.trim().slice(0, 30),
    staying_sober_for: P.why.trim().slice(0, 60),
    tone: P.tone,
    postcards_from_people: P.people,
    region: P.region.trim().slice(0, 40),
  });
  if (error) throw error;
}

export async function recordCheckin(day: DateStr, sober: boolean) {
  const { error } = await supabase.from('checkins').upsert({ day, sober }, { onConflict: 'owner_id,day' });
  if (error) throw error;
}

const hhmm = (t: string) => {
  const v = tmin(t);
  if (v === null) return null;
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
};

export async function saveNotifPrefs(uid: string, N: NotifPrefs) {
  let tz = 'America/Los_Angeles';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz; } catch { /* keep default */ }
  const { error } = await supabase.from('notification_prefs').upsert({
    owner_id: uid,
    enabled: N.on,
    discreet: N.discreet,
    timezone: tz.slice(0, 64),
    morning_time: hhmm(N.morning) || '08:00',
    evening_time: hhmm(N.evening) || '20:00',
    quiet_start: hhmm(N.quietStart) || '22:00',
    quiet_end: hhmm(N.quietEnd) || '07:00',
    kinds: N.k,
  });
  if (error) throw error;
}

export async function savePushToken(token: string) {
  const platform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
  await supabase.rpc('claim_push_token', { p_token: token, p_platform: platform });
}

/** On sign-out: this device stops receiving this account's pushes. */
export async function releasePushTokens() {
  const uid = (await supabase.auth.getUser()).data.user?.id;
  if (uid) await supabase.from('push_tokens').delete().eq('owner_id', uid);
}

/** Delete the account and everything in it (server function, with the person's own session). */
export async function deleteAccount() {
  const { error } = await supabase.functions.invoke('delete-account', { method: 'POST', body: { confirm: true } });
  if (error) throw new Error("Couldn't delete your account. Check your connection and try again.");
}

/** Never show this person notes from the same writer again. The writer stays anonymous. */
export async function blockNoteWriter(noteId: string) {
  const { error } = await supabase.rpc('block_note_writer', { p_note: noteId });
  if (error) throw new Error("Couldn't do that just now. Try again.");
}

export async function reportNote(noteId: string, reason: 'not-helpful' | 'harmful' | 'contact' | 'other') {
  const { error } = await supabase.from('community_note_reports').insert({ note_id: noteId, reason });
  if (error && error.code !== '23505') throw new Error("Couldn't send the report. Try again.");
}

// Pass it on

/** Returns true when the note went live right away (notes by admins skip review). */
export async function sendCommunityNote(note: { body: string; signer: string; region: string; days: number }): Promise<boolean> {
  const { error } = await supabase.from('community_notes').insert({
    body: note.body.trim().slice(0, 240),
    signer: (note.signer.trim() || 'Anonymous').slice(0, 40),
    region: regionLabel(note.region).slice(0, 40),
    days_sober: Math.max(0, Math.min(100000, note.days)),
  });
  if (error) {
    if (/daily limit/i.test(error.message)) throw new Error("You've passed on five notes today. Thank you. Try again tomorrow.");
    if (/^Notes can't/.test(error.message)) throw new Error(`${error.message} Notes reach people in their first week, so they stay inside the app.`);
    throw new Error("Couldn't send. Check your connection and try again.");
  }
  const { data } = await supabase.rpc('is_admin');
  return data === true;
}

// Inviting people

export type Ask = 'any' | 'postcard' | 'milestone' | 'hard';

export async function addContributor(name: string, relationship: string): Promise<string> {
  const { data, error } = await supabase
    .from('contributors')
    .insert({ display_name: name.trim().slice(0, 60), relationship: relationship.trim().slice(0, 40) })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

/** A fresh private link for a contributor. Older links for them are turned off. */
export async function newInviteLink(contributorId: string, ask: Ask, milestone?: number): Promise<string> {
  await supabase.from('contributor_invites').update({ revoked_at: new Date().toISOString() }).eq('contributor_id', contributorId).is('revoked_at', null);
  await supabase.from('contributors').update({ can_send: true }).eq('id', contributorId);
  const { data, error } = await supabase.rpc('create_contributor_invite', { p_contributor_id: contributorId });
  if (error) throw error;
  const base = recorderUrl();
  if (!base) throw new Error('Invite links need the recorder page to be hosted. See README: hosting the recorder.');
  const q = ask === 'milestone' && milestone ? `&p=milestone&m=${milestone}` : ask === 'hard' ? '&p=hard' : ask === 'postcard' ? '&p=postcard' : '';
  return `${base}?t=${data as string}${q}`;
}

export async function turnOffLink(contributorId: string) {
  const { error } = await supabase.from('contributor_invites').update({ revoked_at: new Date().toISOString() }).eq('contributor_id', contributorId).is('revoked_at', null);
  if (error) throw error;
}

export function inviteMessage(opts: { to: string; from: string; ask: Ask; milestoneLabel?: string; link: string }) {
  const what =
    opts.ask === 'milestone'
      ? `a letter I'll open at ${opts.milestoneLabel}`
      : opts.ask === 'hard'
        ? 'a short message I can play when things get hard'
        : opts.ask === 'postcard'
          ? 'a short message of encouragement'
          : 'a message of encouragement, a letter for one of my milestones, or something I can play when things get hard';
  return `Hi ${opts.to}, it's ${opts.from}. I'm using an app to help me through my first year of recovery. Would you record or write me ${what}? No account needed. Tap here: ${opts.link}`;
}
