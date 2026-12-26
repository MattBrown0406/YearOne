import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState as RNAppState } from 'react-native';
import { addDays, today as todayStr, type DateStr } from '../domain/dates';
import { awardMilestones, catchUp, migrate, type Celebration, type Pools } from '../domain/state';
import { mergeStates, stampSections } from '../domain/sync';
import type { AppState } from '../domain/types';
import { cancelReminders, registerPush, scheduleReminders } from './notify';
import { onPlusChange } from './plusState';
import {
  EMPTY_SERVER, loadRemoteState, loadServerData, releasePushTokens, saveNotifPrefs, saveProfile, saveRemoteState,
  syncCheckins, VersionConflict, type ServerData,
} from './remote';
import { supabase } from './supabase';

const key = (uid: string) => `yearone:state:${uid}`;

/** What this phone keeps: the state, the server version it was based on, and whether it has unsaved changes. */
type Local = { state: AppState; base: number; dirty: boolean };

type Ctx = {
  authReady: boolean;
  session: Session | null;
  loaded: boolean;
  /** Set when the account's saved state couldn't be reached on a phone that has no copy of its own. */
  loadError: boolean;
  retryLoad: () => void;
  state: AppState | null;
  today: DateStr;
  server: ServerData;
  pools: Pools;
  sync: 'ok' | 'saving' | 'offline';
  /** Replace the state (only for a value computed from the current state in the same tick). */
  setState: (s: AppState) => void;
  /** Apply a change to the latest state. Safe after an await. */
  update: (fn: (s: AppState) => AppState) => void;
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
  /** Clears everything on this phone for this account (after the account is deleted). */
  forget: () => Promise<void>;
};

const AppCtx = createContext<Ctx | null>(null);

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp outside provider');
  return c;
}

/** The app's state once loaded. Screens under the tabs only render while it exists (see app/(tabs)/_layout). */
export function useLoaded() {
  const c = useApp();
  return { ...c, state: c.state as AppState };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  // Which account the loaded state belongs to (undefined: nothing loaded yet). `loaded` is true only when it
  // matches the account signed in right now, so a fresh sign-in never looks loaded before its data arrives.
  const [loadedFor, setLoadedFor] = useState<string | null | undefined>(undefined);
  const [loadError, setLoadError] = useState(false);
  const [loadNonce, setLoadNonce] = useState(0);
  const [state, setStateRaw] = useState<AppState | null>(null);
  const [today, setToday] = useState(todayStr());
  const [server, setServer] = useState<ServerData>(EMPTY_SERVER);
  const [sync, setSync] = useState<Ctx['sync']>('ok');
  const [sheets, setSheets] = useState<ReactNode[]>([]);
  const [toastMsg, setToastMsg] = useState('');
  const [celQ, setCelQ] = useState<Celebration[]>([]);
  const [replay, setReplay] = useState<{ m: Celebration } | null>(null);
  const uid = session?.user.id ?? null;
  const loaded = authReady && loadedFor === uid;
  const stateRef = useRef<AppState | null>(null);
  const base = useRef(0);
  const dirty = useRef(false);
  const pushed = useRef<{ profile: string; notif: string }>({ profile: '', notif: '' });
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef<Promise<void> | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Stop timers that would save or schedule reminders for the account that was loaded before. */
  const stopTimers = () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (remTimer.current) clearTimeout(remTimer.current);
    saveTimer.current = null;
    remTimer.current = null;
  };

  // Auth
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const writeLocal = useCallback((u: string, s: AppState) => {
    const l: Local = { state: s, base: base.current, dirty: dirty.current };
    AsyncStorage.setItem(key(u), JSON.stringify(l)).catch(() => {});
  }, []);

  const apply = useCallback((s: AppState) => {
    stateRef.current = s;
    setStateRaw(s);
  }, []);

  /**
   * Push this phone's changes. Saved only on top of the server version this phone last saw; if another phone
   * saved in between, the two are merged (nothing earned is lost) and saved again.
   */
  const pushNow = useCallback(async () => {
    if (!uid) return;
    const run = async () => {
      for (let attempt = 0; attempt < 3 && dirty.current && stateRef.current; attempt++) {
        const cur = stateRef.current;
        try {
          base.current = await saveRemoteState(cur, base.current);
          if (stateRef.current === cur) dirty.current = false;
          writeLocal(uid, stateRef.current!);
          const s = stateRef.current!;
          const prof = JSON.stringify([s.profile, s.soberDate]);
          if (prof !== pushed.current.profile) { await saveProfile(uid, s); pushed.current.profile = prof; }
          const nf = JSON.stringify(s.notif);
          if (nf !== pushed.current.notif) { await saveNotifPrefs(uid, s.notif); pushed.current.notif = nf; }
          await syncCheckins(s, [addDays(todayStr(), -2), addDays(todayStr(), -1), todayStr()]);
          setSync(dirty.current ? 'saving' : 'ok');
        } catch (e) {
          if (e instanceof VersionConflict) {
            const r = await loadRemoteState(uid);
            const remote = r.state ? migrate(r.state, todayStr()) : null;
            base.current = r.version;
            if (remote && stateRef.current) apply(mergeStates(stateRef.current, remote));
            continue;
          }
          setSync('offline');
          return;
        }
      }
    };
    saving.current = (saving.current || Promise.resolve()).then(run, run);
    await saving.current;
  }, [uid, apply, writeLocal]);

  const persist = useCallback((s: AppState) => {
    if (!uid) return;
    dirty.current = true;
    writeLocal(uid, s);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSync('saving');
    saveTimer.current = setTimeout(() => { pushNow(); }, 1200);
  }, [uid, pushNow, writeLocal]);

  // Every change the person makes goes through here: note which parts changed, so a merge with another phone keeps them.
  const setState = useCallback((s: AppState) => {
    const prev = stateRef.current;
    const next = prev && prev !== s ? stampSections(prev, s) : s;
    apply(next);
    persist(next);
  }, [apply, persist]);
  const update = useCallback((fn: (s: AppState) => AppState) => {
    const cur = stateRef.current;
    if (!cur) return;
    const next = fn(cur);
    if (next !== cur) setState(next);
  }, [setState]);

  const refreshServer = useCallback(async () => {
    if (!uid) return;
    try {
      setServer(await loadServerData(uid));
    } catch {
      setSync('offline');
    }
  }, [uid]);

  /** Bring in changes saved from another phone. */
  const pullRemote = useCallback(async () => {
    if (!uid || !stateRef.current) return;
    try {
      const r = await loadRemoteState(uid);
      if (r.version <= base.current || !r.state) return;
      const remote = migrate(r.state, todayStr());
      if (!remote) return;
      base.current = r.version;
      if (dirty.current) { apply(mergeStates(stateRef.current, remote)); persist(stateRef.current!); }
      else { apply(remote); writeLocal(uid, remote); }
    } catch { /* offline: try again next time */ }
  }, [uid, apply, persist, writeLocal]);

  // The calendar day rolls over at midnight; coming back to the app also brings in other phones' changes.
  useEffect(() => {
    const tick = () => setToday((t) => (t === todayStr() ? t : todayStr()));
    const id = setInterval(tick, 30_000);
    const sub = RNAppState.addEventListener('change', (st) => {
      if (st === 'active') { tick(); pullRemote(); refreshServer(); }
      else if (dirty.current) pushNow();
    });
    return () => { clearInterval(id); sub.remove(); };
  }, [pullRemote, refreshServer, pushNow]);

  // Load the person's state for this account.
  useEffect(() => {
    let live = true;
    stopTimers();
    setLoadError(false);
    apply(null as unknown as AppState);
    stateRef.current = null;
    setServer(EMPTY_SERVER);
    setSheets([]);
    setCelQ([]);
    setReplay(null);
    base.current = 0;
    dirty.current = false;
    if (!uid) { setLoadedFor(null); return; }
    (async () => {
      const t = todayStr();
      let local: Local | null = null;
      try {
        const raw = await AsyncStorage.getItem(key(uid));
        if (raw) {
          const j = JSON.parse(raw);
          // Older builds stored the bare state.
          const l: Local = j && j.state && typeof j.base === 'number' ? j : { state: j, base: 0, dirty: true };
          const st = migrate(l.state, t);
          local = st ? { state: st, base: l.base, dirty: l.dirty } : null;
        }
      } catch { local = null; }
      let remote: { state: AppState | null; version: number } | null = null;
      try {
        const r = await loadRemoteState(uid);
        remote = { state: r.state ? migrate(r.state, t) : null, version: r.version };
      } catch { remote = null; }
      if (!live) return;
      if (!remote && !local) {
        // Never start onboarding over an account we couldn't check: that could replace a whole year.
        setLoadError(true);
        setLoadedFor(uid);
        return;
      }
      let pick: AppState | null;
      if (!remote) {
        pick = local!.state;
        base.current = local!.base;
        dirty.current = local!.dirty;
        setSync('offline');
      } else if (!local) {
        pick = remote.state;
        base.current = remote.version;
      } else if (remote.version > local.base) {
        base.current = remote.version;
        pick = local.dirty && remote.state ? mergeStates(local.state, remote.state) : remote.state || local.state;
        dirty.current = local.dirty;
      } else {
        pick = local.state;
        base.current = local.base;
        dirty.current = local.dirty;
      }
      apply(pick as AppState);
      setLoadedFor(uid);
      if (pick) {
        pushed.current = { profile: JSON.stringify([pick.profile, pick.soberDate]), notif: '' };
        writeLocal(uid, pick);
        if (dirty.current) pushNow();
        // Keeps the server's time zone current for this person (for reminders sent from the server).
        saveNotifPrefs(uid, pick.notif).then(() => { pushed.current.notif = JSON.stringify(pick!.notif); }).catch(() => {});
      }
      refreshServer();
      registerPush();
    })();
    return () => { live = false; };
  }, [uid, loadNonce, refreshServer, apply, writeLocal, pushNow]);

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 3200);
  }, []);

  const pools = useMemo(() => ({ people: server.people, community: server.community }), [server]);

  // Daily housekeeping (Contract changes, plan weeks, ladder) and milestones, applied in order to the latest state.
  const caught = useRef('');
  useEffect(() => {
    const s = stateRef.current;
    if (!s || !uid) return;
    const k = `${uid}:${today}`;
    let next = s;
    if (caught.current !== k) {
      caught.current = k;
      const r = catchUp(next, today, pools);
      next = r.state;
      r.effects.forEach((e) => {
        if (e.toast) toast(e.toast);
        if (e.card) toast(`${e.why} A postcard is in Rewards.`);
      });
    }
    const m = awardMilestones(next, today);
    next = m.state;
    if (m.queue.length) setCelQ((q) => q.concat(m.queue));
    if (next !== s) setState(next);
  }, [state, today, uid, pools, setState, toast]);

  // Rebuild the phone's reminders a moment after anything changes, including Plus turning on or off.
  const [plusTick, setPlusTick] = useState(0);
  useEffect(() => onPlusChange(() => setPlusTick((n) => n + 1)), []);
  useEffect(() => {
    if (remTimer.current) clearTimeout(remTimer.current);
    remTimer.current = null;
    if (!state) return;
    remTimer.current = setTimeout(() => { scheduleReminders(state, today).catch(() => {}); }, 2000);
  }, [state, today, plusTick]);

  const forget = useCallback(async () => {
    stopTimers();
    dirty.current = false;
    if (uid) await AsyncStorage.removeItem(key(uid)).catch(() => {});
    await cancelReminders();
    setSheets([]);
    setCelQ([]);
    setReplay(null);
  }, [uid]);

  const value: Ctx = {
    authReady,
    session,
    loaded,
    loadError,
    retryLoad: () => setLoadNonce((n) => n + 1),
    state,
    today,
    server,
    pools,
    sync,
    setState,
    update,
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
      if (dirty.current) await pushNow();
      // If changes couldn't be saved, keep this phone's copy so they aren't lost; otherwise clear it.
      const unsaved = dirty.current;
      await releasePushTokens().catch(() => {});
      if (!unsaved) await forget();
      else {
        // Saving again after a merge would restart these; the copy on this phone is already written.
        stopTimers();
        await cancelReminders();
        setSheets([]); setCelQ([]); setReplay(null);
      }
      await supabase.auth.signOut();
    },
    forget,
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
