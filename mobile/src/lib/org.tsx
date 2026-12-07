import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { addDays, type DateStr } from '../domain/dates';
import { memberCapital, memberDays, memberLife } from '../domain/org';
import { BrandProvider, brandFrom } from './brand';
import { useApp } from './store';
import { supabase } from './supabase';

/** The treatment program a person joined, if any (from my_org()). */
export type Org = {
  member_id: string; org_id: string; name: string; short_name: string; program: string;
  color_primary: string; color_accent: string; logo_path: string | null; discharged_on: DateStr; consented_at: string;
  /** The member chose to let the program see them by name (off by default). */
  identified: boolean;
  /** The consent text version they agreed to (older members may be on 1 until they agree to the newer text). */
  consent_version: number;
  /** Outreach alerts: staff see a note to reach out if they go quiet or report a return to use. */
  alerts: boolean;
  /** The program's support line for its alumni, if it set one. */
  support_phone: string;
  support_hours: string;
};

/**
 * The version of the consent text people agree to when they join. Bump it when the text changes.
 * 2: adds treatment appointments kept and the monthly recovery capital total.
 * 3: adds monthly life outcomes (housing, work or school, ER or hospital, legal trouble, treatment stays).
 */
export const CONSENT_VERSION = 3;

type OrgCtx = {
  org: Org | null;
  join: (code: string, discharged: DateStr) => Promise<Org>;
  leave: () => Promise<void>;
  refresh: () => Promise<void>;
  setIdentified: (on: boolean) => Promise<void>;
  setAlerts: (on: boolean) => Promise<void>;
  agree: () => Promise<void>;
};
const Ctx = createContext<OrgCtx>({ org: null, join: async () => { throw new Error('not ready'); }, leave: async () => {}, refresh: async () => {}, setIdentified: async () => {}, setAlerts: async () => {}, agree: async () => {} });
export const useOrg = () => useContext(Ctx);

const cacheKey = (uid: string) => `yearone.org.${uid}`;
const UPLOAD_EVERY_MS = 30 * 60_000;

/**
 * Loads the person's program (cached on the phone, so the co-branding works offline), applies its brand, and keeps
 * the center's daily summaries up to date: everything since discharge right after joining, then the last two weeks
 * at most every half hour while the app is in use. Nothing is sent unless the person has joined.
 */
export function OrgProvider({ children }: { children: ReactNode }) {
  const { session, state, today } = useApp();
  const uid = session?.user.id ?? null;
  const [org, setOrg] = useState<Org | null>(null);
  const lastUpload = useRef(0);
  const needFull = useRef(false);

  const save = useCallback((o: Org | null) => {
    setOrg(o);
    if (uid) (o ? AsyncStorage.setItem(cacheKey(uid), JSON.stringify(o)) : AsyncStorage.removeItem(cacheKey(uid))).catch(() => {});
  }, [uid]);

  const refresh = useCallback(async () => {
    if (!uid) return;
    const { data, error } = await supabase.rpc('my_org');
    if (!error) save((data as Org | null) || null);
  }, [uid, save]);

  useEffect(() => {
    setOrg(null);
    lastUpload.current = 0;
    if (!uid) return;
    AsyncStorage.getItem(cacheKey(uid)).then((v) => { if (v) setOrg(JSON.parse(v)); }).catch(() => {});
    refresh().catch(() => {});
  }, [uid, refresh]);

  const join = useCallback(async (code: string, discharged: DateStr) => {
    const { data, error } = await supabase.rpc('join_org', { p_code: code.trim().toUpperCase(), p_discharged: discharged, p_consent: CONSENT_VERSION });
    if (error) {
      if (/code not found/i.test(error.message)) throw new Error("That code wasn't found. Check it with your program, or ask them for a new one.");
      if (/out of range/i.test(error.message)) throw new Error('Use a discharge date within the last two years, or up to a year ahead.');
      throw new Error("Couldn't join right now. Check your connection and try again.");
    }
    const o = data as Org;
    save(o);
    needFull.current = true;
    lastUpload.current = 0;
    return o;
  }, [save]);

  const leave = useCallback(async () => {
    const { error } = await supabase.rpc('leave_org');
    if (error) throw new Error("Couldn't leave right now. Check your connection and try again.");
    save(null);
  }, [save]);

  const setIdentified = useCallback(async (on: boolean) => {
    const { data, error } = await supabase.rpc('set_org_identified', { p_on: on });
    if (error) throw new Error("Couldn't change that right now. Check your connection and try again.");
    save((data as Org | null) || null);
  }, [save]);

  const setAlerts = useCallback(async (on: boolean) => {
    const { data, error } = await supabase.rpc('set_org_alerts', { p_on: on });
    if (error) throw new Error(/share your name/.test(error.message) ? 'Let your program see you by name first.' : "Couldn't change that right now. Check your connection and try again.");
    save((data as Org | null) || null);
  }, [save]);

  // Agree to the current consent text (for people who joined under an older one).
  const agree = useCallback(async () => {
    const { data, error } = await supabase.rpc('org_consent', { p_version: CONSENT_VERSION });
    if (error) throw new Error("Couldn't save that right now. Check your connection and try again.");
    save((data as Org | null) || null);
    needFull.current = true;
    lastUpload.current = 0;
  }, [save]);

  // Keep the center's summaries current. Nothing is sent before discharge or for anyone not enrolled.
  const monthly = useRef('');
  useEffect(() => {
    if (!org || !state) return;
    const now = Date.now();
    // A new monthly check (recovery capital or life outcomes) goes out right away, not at the next half-hourly send.
    const mk = `${org.member_id}|${org.consent_version}|${state.rc.length}|${state.life.length}`;
    const fresh = mk !== monthly.current;
    if (!needFull.current && !fresh && now - lastUpload.current < UPLOAD_EVERY_MS) return;
    monthly.current = mk;
    const full = needFull.current || lastUpload.current === 0;
    const rows = memberDays(state, org.discharged_on, today, full ? undefined : addDays(today, -13));
    lastUpload.current = now;
    needFull.current = false;
    if (rows.length) supabase.rpc('save_member_days', { p_rows: rows }).then(({ error }) => { if (error) lastUpload.current = 0; }, () => { lastUpload.current = 0; });
    // Recovery capital totals (never the answers), from the day they joined on. Consent version 2 or later only.
    if ((org.consent_version ?? 1) >= 2) {
      const caps = memberCapital(state, org.discharged_on, org.consented_at);
      if (caps.length) supabase.rpc('save_member_barc', { p_rows: caps }).then(() => {}, () => {});
    }
    if ((org.consent_version ?? 1) >= 3) {
      const life = memberLife(state, org.discharged_on, org.consented_at);
      if (life.length) supabase.rpc('save_member_life', { p_rows: life }).then(() => {}, () => {});
    }
  }, [org, state, today]);

  const value = useMemo(() => ({ org, join, leave, refresh, setIdentified, setAlerts, agree }), [org, join, leave, refresh, setIdentified, setAlerts, agree]);
  const brand = useMemo(() => brandFrom(org), [org]);
  return (
    <Ctx.Provider value={value}>
      <BrandProvider brand={brand}>{children}</BrandProvider>
    </Ctx.Provider>
  );
}
