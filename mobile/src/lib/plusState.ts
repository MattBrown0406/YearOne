/** The latest Plus answer, for code outside React (reminder scheduling). Set by PlusProvider. */
export const plusNow = { active: false };

const listeners = new Set<() => void>();
/** PlusProvider calls this; reminders are rebuilt when Plus turns on or off (the Sunday review reminder is Plus). */
export function setPlusActive(v: boolean) {
  if (plusNow.active === v) return;
  plusNow.active = v;
  listeners.forEach((f) => f());
}
export function onPlusChange(f: () => void): () => void {
  listeners.add(f);
  return () => { listeners.delete(f); };
}
