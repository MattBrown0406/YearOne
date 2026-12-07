import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { useOrg } from './org';
import { setPlusActive } from './plusState';
import { useApp } from './store';
import { supabase } from './supabase';

/**
 * Year One Plus. Who has it: an App Store subscription (verified by our server from Apple's signed transaction), a
 * treatment program seat, or (once Year One has 1,000 users) a hardship grant. The server decides; the phone caches
 * the answer so Plus screens work offline.
 *
 * What's free forever: everything that keeps someone safe (Support, Not Alone, crisis help, Reach my program), being
 * honest (check-ins, a return to use, the day count), what other people give (messages from family and a program),
 * the plan itself (meetings, appointments with "Did you go?", medication and refills), the Seven, the Contract,
 * warning signs, rewards, and the first recovery capital check. Losing Plus never takes anything away.
 */
export const PRODUCTS = ['com.yearone.recovery.plus.monthly', 'com.yearone.recovery.plus.yearly'];

export type PlusStatus = {
  plus: boolean; source: 'apple' | 'program' | 'grant' | null; expires_at: string | null; product_id: string | null;
  hardship_open: boolean; hardship_until: string | null;
};
export type PlusProduct = { id: string; title: string; price: string; period: 'month' | 'year'; intro: string };

const EMPTY: PlusStatus = { plus: false, source: null, expires_at: null, product_id: null, hardship_open: false, hardship_until: null };
const cacheKey = (uid: string) => `yearone.plus.${uid}`;


type Iap = typeof import('expo-iap');
// The store module only exists in the iPhone app (not the web app, not Android for now).
function iap(): Iap | null {
  if (Platform.OS !== 'ios') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-iap');
  } catch {
    return null;
  }
}

type Ctx = {
  status: PlusStatus;
  active: boolean;
  /** The store can sell Plus on this device (iPhone, signed in, store reachable). */
  canBuy: boolean;
  products: PlusProduct[];
  loadProducts: () => Promise<void>;
  buy: (id: string) => Promise<'started' | 'unavailable'>;
  restore: () => Promise<boolean>;
  manage: () => void;
  hardship: () => Promise<void>;
  refresh: () => Promise<void>;
  busy: boolean;
  error: string;
};
const PlusCtx = createContext<Ctx>({
  status: EMPTY, active: false, canBuy: false, products: [], loadProducts: async () => {}, buy: async () => 'unavailable',
  restore: async () => false, manage: () => {}, hardship: async () => {}, refresh: async () => {}, busy: false, error: '',
});
export const usePlus = () => useContext(PlusCtx);

export function PlusProvider({ children }: { children: ReactNode }) {
  const { session } = useApp();
  const { org } = useOrg();
  const uid = session?.user.id ?? null;
  const [status, setStatus] = useState<PlusStatus>(EMPTY);
  const [products, setProducts] = useState<PlusProduct[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const connected = useRef(false);
  const store = iap();

  const save = useCallback((s: PlusStatus) => {
    setStatus(s);
    setPlusActive(s.plus);
    if (uid) AsyncStorage.setItem(cacheKey(uid), JSON.stringify(s)).catch(() => {});
  }, [uid]);

  const refresh = useCallback(async () => {
    if (!uid) return;
    const { data, error: e } = await supabase.rpc('plus_status');
    if (!e && data) save({ ...EMPTY, ...(data as PlusStatus) });
  }, [uid, save]);

  /** Send Apple's signed transactions to our server, which checks them with Apple's certificates. */
  const verify = useCallback(async (tokens: string[]) => {
    const list = tokens.filter(Boolean).slice(0, 10);
    if (!list.length) return;
    await supabase.functions.invoke('iap-verify', { body: { transactions: list } }).catch(() => {});
    await refresh();
  }, [refresh]);

  const connect = useCallback(async () => {
    if (!store || connected.current) return !!store;
    try { await store.initConnection(); connected.current = true; return true; } catch { return false; }
  }, [store]);

  // Load the cached answer, then ask the server; on iPhone, also report any subscription the store already knows
  // about (renewals, a purchase made on another device), so the server stays current.
  useEffect(() => {
    setStatus(EMPTY);
    setPlusActive(false);
    if (!uid) return;
    AsyncStorage.getItem(cacheKey(uid)).then((v) => { if (v) { const s = JSON.parse(v) as PlusStatus; setStatus(s); setPlusActive(s.plus); } }).catch(() => {});
    refresh().catch(() => {});
    if (!store) return;
    (async () => {
      if (!(await connect())) return;
      const ps = await store.getAvailablePurchases().catch(() => []);
      await verify(ps.filter((p) => PRODUCTS.includes(p.productId)).map((p) => p.purchaseToken ?? ''));
    })().catch(() => {});
  }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps

  // Joining or leaving a treatment program changes Plus (a program seat includes it).
  useEffect(() => { if (uid) refresh().catch(() => {}); }, [org?.member_id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Purchases complete asynchronously: verify, then finish the transaction with Apple.
  useEffect(() => {
    if (!store || !uid) return;
    const ok = store.purchaseUpdatedListener(async (p) => {
      if (!PRODUCTS.includes(p.productId)) return;
      await verify([p.purchaseToken ?? '']);
      await store.finishTransaction({ purchase: p, isConsumable: false }).catch(() => {});
      setBusy(false);
    });
    const bad = store.purchaseErrorListener((e) => {
      setBusy(false);
      if (!/cancel/i.test(String((e as { code?: string }).code ?? e.message))) setError("The purchase didn't go through. You weren't charged.");
    });
    return () => { ok.remove(); bad.remove(); };
  }, [store, uid, verify]);

  const loadProducts = useCallback(async () => {
    if (!store || !(await connect())) return;
    try {
      const list = (await store.fetchProducts({ skus: PRODUCTS, type: 'subs' })) as unknown as Record<string, unknown>[];
      setProducts(PRODUCTS.map((id) => list.find((p) => p.id === id)).filter(Boolean).map((p) => {
        const x = p as Record<string, unknown>;
        const free = x.introductoryPricePaymentModeIOS === 'free-trial' || x.introductoryPricePaymentModeIOS === 'FREE_TRIAL';
        const n = Number(x.introductoryPriceNumberOfPeriodsIOS || 0);
        const unit = String(x.introductoryPriceSubscriptionPeriodIOS || '').toLowerCase();
        return {
          id: String(x.id), title: String(x.displayNameIOS || x.title || ''), price: String(x.displayPrice || ''),
          period: String(x.id).endsWith('yearly') ? 'year' : 'month',
          intro: free && n ? `Free for ${n} ${unit || 'period'}${n === 1 ? '' : 's'}, then` : '',
        } as PlusProduct;
      }));
    } catch {
      setProducts([]);
    }
  }, [store, connect]);

  const buy = useCallback(async (id: string) => {
    if (!store || !uid || !(await connect())) return 'unavailable' as const;
    setError('');
    setBusy(true);
    try {
      // The account id rides along with the purchase, so Apple's server notifications can find the account.
      await store.requestPurchase({ request: { apple: { sku: id, appAccountToken: uid } }, type: 'subs' });
      // A purchase can wait on approval (Ask to Buy) and send nothing back for a long time: don't hold the buttons.
      setTimeout(() => setBusy(false), 60000);
      return 'started' as const;
    } catch {
      setBusy(false);
      setError("The purchase didn't go through. You weren't charged.");
      return 'unavailable' as const;
    }
  }, [store, uid, connect]);

  const restore = useCallback(async () => {
    if (!store || !(await connect())) return false;
    setBusy(true);
    try {
      await store.restorePurchases().catch(() => {});
      const ps = await store.getAvailablePurchases();
      await verify(ps.filter((p) => PRODUCTS.includes(p.productId)).map((p) => p.purchaseToken ?? ''));
      return ps.some((p) => PRODUCTS.includes(p.productId));
    } finally {
      setBusy(false);
    }
  }, [store, connect, verify]);

  const manage = useCallback(() => { store?.deepLinkToSubscriptions({}).catch(() => {}); }, [store]);

  const hardship = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('plus_hardship');
    if (e) throw new Error(/not open/.test(e.message) ? "This isn't available yet." : "Couldn't do that right now. Try again.");
    save({ ...EMPTY, ...(data as PlusStatus) });
  }, [save]);

  const value = useMemo<Ctx>(() => ({
    status, active: status.plus, canBuy: !!store && !!uid, products, loadProducts, buy, restore, manage, hardship, refresh, busy, error,
  }), [status, store, uid, products, loadProducts, buy, restore, manage, hardship, refresh, busy, error]);
  return <PlusCtx.Provider value={value}>{children}</PlusCtx.Provider>;
}
