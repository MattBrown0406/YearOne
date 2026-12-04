import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState as RNAppState } from 'react-native';
import { today as todayStr, type DateStr } from '../domain/dates';
import { awardMilestones, catchUp, migrate, type Celebration, type Pools } from '../domain/state';
import type { AppState } from '../domain/types';
import { registerPush, scheduleReminders } from './notify';
import { EMPTY_SERVER, loadRemoteState, loadServerData, saveNotifPrefs, saveProfile, saveRemoteState, type ServerData } from './remote';
import { supabase } from './supabase';

const key = (uid: string) => `yearone:state:${uid}`;

type Ctx = {
  authReady: boolean;
  session: Session | null;
  loaded: boolean;
  state: AppState | null;
  today: DateStr;
  server: ServerData;
  pools: Pools;
  sync: 'ok' | 'saving' | 'offline';
  setState: (s: AppState) => void;
  refreshServer: () => Promise<void>;
  sheets: ReactNode[];
  openSheet: (n: ReactNode) => void;
  /** Close every open sheet and show this one. */
  showOnly: (n: ReactNode) => void;
  replaceSheet: (n: ReactNode) => void;
  closeSheet: () => void;
  closeAll: () => void;
  toastMsg: string;
  toast: (m: string) => void;
  celQ: Celebration[];
  replay: { m: Celebration } | null;
  celebrate: (m: Celebration) => void;
  doneCelebration: () => void;
  signOut: () => Promise<void>;
};

const AppCtx = createContext<Ctx | null>(null);

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp outside provider');
  return c;
}

/** The app's state once loaded (screens under the tabs only render then). */
export function useLoaded() {
  const c = useApp();
  if (!c.state) throw new Error('state not loaded');
  return { ...c, state: c.state };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [state, setStateRaw] = useState<AppState | null>(null);
  const [today, setToday] = useState(todayStr());
  const [server, setServer] = useState<ServerData>(EMPTY_SERVER);
  const [sync, setSync] = useState<Ctx['sync']>('ok');
  const [sheets, setSheets] = useState<ReactNode[]>([]);
  const [toastMsg, setToastMsg] = useState('');
  const [celQ, setCelQ] = useState<Celebration[]>([]);
  const [replay, setReplay] = useState<{ m: Celebration } | null>(null);
  const uid = session?.user.id ?? null;
  const stateRef = useRef<AppState | null>(null);
  const pushed = useRef<{ profile: string; notif: string }>({ profile: '', notif: '' });
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Auth
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // The calendar day rolls over at midnight and when the app comes back to the foreground.
  useEffect(() => {
    const tick = () => setToday((t) => (t === todayStr() ? t : todayStr()));
    const id = setInterval(tick, 30_000);
    const sub = RNAppState.addEventListener('change', (st) => { if (st === 'active') tick(); });
    return () => { clearInterval(id); sub.remove(); };
  }, []);

  const refreshServer = useCallback(async () => {
    if (!uid) return;
    try {
      setServer(await loadServerData(uid));
    } catch {
      setSync('offline');
    }
  }, [uid]);

  // Load the person's state: the newer of this phone's copy and the server's.
  useEffect(() => {
    let live = true;
    setLoaded(false);
    setStateRaw(null);
    stateRef.current = null;
    setServer(EMPTY_SERVER);
    if (!uid) { setLoaded(true); return; }
    (async () => {
      const t = todayStr();
      let local: AppState | null = null;
      try { const raw = await AsyncStorage.getItem(key(uid)); local = raw ? migrate(JSON.parse(raw), t) : null; } catch { local = null; }
      let remote: AppState | null = null;
      try { const r = await loadRemoteState(uid); remote = r ? migrate(r.state, t) : null; } catch { setSync('offline'); }
      let pick = local;
      if (remote && (!local || remote.updatedAt > local.updatedAt)) pick = remote;
      if (!live) return;
      stateRef.current = pick;
      setStateRaw(pick);
      setLoaded(true);
      if (pick) {
        pushed.current = { profile: JSON.stringify([pick.profile, pick.soberDate]), notif: JSON.stringify(pick.notif) };
        if (pick !== remote) { try { await saveRemoteState(uid, pick); } catch { /* retried on next save */ } }
      }
      refreshServer();
      registerPush();
    })();
    return () => { live = false; };
  }, [uid, refreshServer]);

  const persist = useCallback((s: AppState) => {
    if (!uid) return;
    AsyncStorage.setItem(key(uid), JSON.stringify(s)).catch(() => {});
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSync('saving');
    saveTimer.current = setTimeout(async () => {
      const cur = stateRef.current;
      if (!cur) return;
      try {
        await saveRemoteState(uid, cur);
        const prof = JSON.stringify([cur.profile, cur.soberDate]);
        if (prof !== pushed.current.profile) { await saveProfile(uid, cur); pushed.current.profile = prof; }
        const nf = JSON.stringify(cur.notif);
        if (nf !== pushed.current.notif) { await saveNotifPrefs(uid, cur.notif); pushed.current.notif = nf; }
        setSync('ok');
      } catch {
        setSync('offline');
      }
    }, 1200);
  }, [uid]);

  const setState = useCallback((s: AppState) => {
    stateRef.current = s;
    setStateRaw(s);
    persist(s);
  }, [persist]);

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 3200);
  }, []);

  const pools = useMemo(() => ({ people: server.people, community: server.community }), [server]);

  // Daily housekeeping when the day changes or the state first loads.
  const caught = useRef('');
  useEffect(() => {
    const s = stateRef.current;
    if (!s || !uid) return;
    const k = `${uid}:${today}`;
    if (caught.current === k) return;
    caught.current = k;
    const r = catchUp(s, today, pools);
    if (r.state !== s) setState(r.state);
    r.effects.forEach((e) => {
      if (e.toast) toast(e.toast);
      if (e.card) toast(`${e.why} A postcard is in Rewards.`);
    });
  }, [today, uid, loaded, pools, setState, toast]);

  // Award milestones whenever the state or the day changes.
  useEffect(() => {
    if (!state) return;
    const r = awardMilestones(state, today);
    if (r.state !== state) {
      setState(r.state);
      if (r.queue.length) setCelQ((q) => q.concat(r.queue));
    }
  }, [state, today, setState]);

  // Rebuild the phone's reminders a moment after anything changes.
  const remTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!state) return;
    if (remTimer.current) clearTimeout(remTimer.current);
    remTimer.current = setTimeout(() => { scheduleReminders(state, today).catch(() => {}); }, 2000);
  }, [state, today]);

  const value: Ctx = {
    authReady,
    session,
    loaded,
    state,
    today,
    server,
    pools,
    sync,
    setState,
    refreshServer,
    sheets,
    openSheet: (n) => setSheets((x) => x.concat([n])),
    showOnly: (n) => setSheets([n]),
    replaceSheet: (n) => setSheets((x) => x.slice(0, -1).concat([n])),
    closeSheet: () => setSheets((x) => x.slice(0, -1)),
    closeAll: () => setSheets([]),
    toastMsg,
    toast,
    celQ,
    replay,
    celebrate: (m) => setReplay({ m }),
    doneCelebration: () => { if (replay) setReplay(null); else setCelQ((q) => q.slice(1)); },
    signOut: async () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      const cur = stateRef.current;
      if (uid && cur) { try { await saveRemoteState(uid, cur); } catch { /* local copy remains */ } }
      setSheets([]);
      await supabase.auth.signOut();
    },
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
