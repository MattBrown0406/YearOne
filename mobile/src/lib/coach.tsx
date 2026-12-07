import { useEffect, useRef } from 'react';
import { shareDays } from '../domain/share';
import { useApp } from './store';
import { supabase } from './supabase';

const EVERY_MS = 30 * 60_000;

/**
 * Keeps a sponsor's or coach's view current: while anyone the person invited is connected, the phone sends the last
 * 30 days of shareable numbers (at most every half hour while the app is in use). The server keeps only the fields
 * each coach is allowed, and deletes everything when no one is connected.
 */
export function CoachSync() {
  const { session, state, today } = useApp();
  const last = useRef(0);
  useEffect(() => { last.current = 0; }, [session?.user.id]);
  useEffect(() => {
    if (!session || !state) return;
    if (Date.now() - last.current < EVERY_MS) return;
    last.current = Date.now();
    (async () => {
      const { data } = await supabase.rpc('my_coaches');
      if (!((data as { accepted: boolean }[]) || []).some((c) => c.accepted)) return;
      await supabase.rpc('save_share_days', { p_rows: shareDays(state, today) });
    })().catch(() => { last.current = 0; });
  }, [session, state, today]);
  return null;
}

/** Send now (after the person changes what a coach sees). */
export async function syncCoachNow(state: Parameters<typeof shareDays>[0], today: string) {
  await supabase.rpc('save_share_days', { p_rows: shareDays(state, today) }).then(() => {}, () => {});
}
