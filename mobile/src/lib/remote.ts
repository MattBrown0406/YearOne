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
  contributors: { display_name: string; relationship: string } | null;
};

const fromName = (r: PostcardRow) => r.contributors?.display_name || 'Someone who cares about you';

/** Everything that comes from other people: postcards, letters, hard-moment messages and approved Pass it on notes. */
export async function loadServerData(uid: string): Promise<ServerData> {
  const [pc, cn, ct, inv] = await Promise.all([
    supabase
      .from('postcards')
      .select('id, kind, body, audio_path, duration_seconds, tier, purpose, open_at_days, contributor_id, delivered_at, contributors(display_name, relationship)')
      .eq('owner_id', uid)
      .eq('status', 'ready')
      .order('created_at', { ascending: true })
      .limit(500),
    supabase
      .from('community_notes')
      .select('id, body, signer, region, days_sober')
      .eq('status', 'approved')
      .neq('author_id', uid)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase.from('contributors').select('id, display_name, relationship, can_send').eq('owner_id', uid).order('created_at'),
    supabase.from('contributor_invites').select('contributor_id, expires_at, revoked_at').eq('owner_id', uid),
  ]);
  if (pc.error) throw pc.error;
  const rows = (pc.data || []) as unknown as PostcardRow[];
  const people: PeopleCard[] = [];
  const letters: PeopleLetter[] = [];
  const hard: HardMessage[] = [];
  rows.forEach((r) => {
    const base = { id: r.id, f: fromName(r), r: r.contributors?.relationship || '', x: r.body || '', audioPath: r.audio_path, duration: r.duration_seconds };
    if (r.purpose === 'milestone' && r.open_at_days) letters.push({ id: r.id, d: r.open_at_days, f: base.f, x: base.x, audioPath: base.audioPath, duration: base.duration });
    else if (r.purpose === 'hard_moment') hard.push(base);
    else people.push({ ...base, t: r.tier });
  });
  const community: CommunityCard[] = (cn.data || []).map((n) => ({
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
  const { data, error } = await supabase.storage.from('postcard-audio').createSignedUrl(path, 3600);
  return error ? null : data.signedUrl;
}

// App state

export async function loadRemoteState(uid: string): Promise<{ state: unknown; updatedAt: string } | null> {
  const { data, error } = await supabase.from('user_state').select('state, updated_at').eq('owner_id', uid).maybeSingle();
  if (error) throw error;
  if (!data || !data.state || Object.keys(data.state as object).length === 0) return null;
  return { state: data.state, updatedAt: data.updated_at };
}

export async function saveRemoteState(uid: string, s: AppState) {
  const { error } = await supabase.from('user_state').upsert({ owner_id: uid, state: s, version: s.v, updated_at: s.updatedAt });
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
  await supabase.from('push_tokens').upsert({ token, platform, last_seen_at: new Date().toISOString() }, { onConflict: 'token' });
}

// Pass it on

export async function sendCommunityNote(note: { body: string; signer: string; region: string; days: number }) {
  const { error } = await supabase.from('community_notes').insert({
    body: note.body.trim().slice(0, 240),
    signer: (note.signer.trim() || 'Anonymous').slice(0, 40),
    region: regionLabel(note.region).slice(0, 40),
    days_sober: Math.max(0, Math.min(100000, note.days)),
  });
  if (error) {
    if (/daily limit/i.test(error.message)) throw new Error("You've passed on five notes today. Thank you. Try again tomorrow.");
    throw error;
  }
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
