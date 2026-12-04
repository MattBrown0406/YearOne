import React from 'react';
import { Linking } from 'react-native';
import type { Effect } from '../domain/state';
import * as D from '../domain/state';
import type { Drawn } from '../domain/types';
import { PostcardSheet } from '../sheets/Postcard';
import { markDelivered, recordCheckin } from './remote';
import { useLoaded } from './store';

/** Operations screens call: update state, tell the server what it needs to know, and show what was earned. */
export function useActions() {
  const app = useLoaded();
  const { state: s, today, pools, setState, toast, showOnly } = app;

  const showCard = (card: Drawn, why?: string) => {
    if (card.src === 'p') markDelivered(card.id).catch(() => {});
    showOnly(<PostcardSheet card={card} why={why} />);
  };
  const run = (e: Effect) => {
    if (e.card) showCard(e.card, e.why);
    else if (e.toast) toast(e.toast);
  };

  return {
    showCard,
    checkIn() {
      const r = D.checkIn(s, today, pools);
      setState(r.state);
      if (r.state !== s) recordCheckin(today, true).catch(() => {});
      run(r.effect);
    },
    togglePlan(key: string) {
      const r = D.togglePlanItem(s, today, key, pools);
      setState(r.state);
      run(r.effect);
    },
    /** Log a call (and dial when asked). `quiet` keeps the current flow open: no postcard sheet, just a note. */
    logCall(personId: string, dial?: boolean, quiet?: boolean) {
      const p = s.seven.find((x) => x.id === personId);
      if (dial && p?.phone) Linking.openURL(`tel:${p.phone.replace(/[^\d+]/g, '')}`).catch(() => {});
      const r = D.logCall(s, personId, today, pools);
      setState(r.state);
      if (quiet) toast(r.effect.card ? `Call with ${p?.n ?? 'them'} logged. A postcard is waiting in Rewards.` : `Call with ${p?.n ?? 'them'} logged.`);
      else if (!dial) run(r.effect);
      else if (r.effect.card) setTimeout(() => run(r.effect), 600);
    },
    returnToUse() {
      setState(D.returnToUse(s, today));
      recordCheckin(today, false).catch(() => {});
    },
  };
}

export const dial = (n: string) => Linking.openURL(`tel:${n}`).catch(() => {});
export const text = (n: string) => Linking.openURL(`sms:${n}`).catch(() => {});
