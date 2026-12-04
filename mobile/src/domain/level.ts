import type { AppState } from './types';

/** Kept days per level. */
export const STEP = 7;
export const MAX_LEVEL = 10;
/** Kept days after a return to use before the earlier level comes back. */
export const RETURN_AFTER = 3;

/** A kept day: climb a level every STEP kept days, or restore the earlier level after RETURN_AFTER. */
export function bump(s: AppState): void {
  s.run++;
  if (s.prior && s.run >= RETURN_AFTER) {
    s.level = Math.max(s.level, s.prior);
    s.prior = 0;
  } else if (s.run % STEP === 0) s.level = Math.min(MAX_LEVEL, s.level + 1);
}

/** A return to use: level goes to 1 for now, and the earlier level is remembered so it can come back. */
export function knock(s: AppState): void {
  if (s.level > 1) s.prior = Math.max(s.prior, s.level);
  s.level = 1;
  s.run = 0;
}
