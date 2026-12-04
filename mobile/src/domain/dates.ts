// Calendar days as local 'YYYY-MM-DD' strings. Never toISOString: that's UTC and shifts the day.
export type DateStr = string;

export const toStr = (d: Date): DateStr =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const parse = (s: DateStr): Date => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const today = (now: Date = new Date()): DateStr => toStr(now);

export const addDays = (s: DateStr, n: number): DateStr => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return toStr(d);
};

/** Whole days from a to b (b - a). Rounded so daylight-saving changes don't shift the count. */
export const diffDays = (a: DateStr, b: DateStr): number => Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5);

export const dow = (s: DateStr): number => parse(s).getDay();

export const isValidDate = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && toStr(parse(s)) === s;

export const fmtShort = (s: DateStr) => parse(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
export const fmtLong = (s: DateStr) => parse(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const pl = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const daysSober = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'day' : 'days'} sober`;

/** '8:00 am' -> minutes after midnight, or null when it doesn't parse. */
export const tmin = (s: string | undefined | null): number | null => {
  const m = /^(\d{1,2}):(\d{2})\s*(am|pm)$/i.exec((s || '').trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 1 || hh > 12 || mm > 59) return null;
  let h = hh % 12;
  if (/pm/i.test(m[3])) h += 12;
  return h * 60 + mm;
};

/** minutes after midnight -> '8:00 am' (wraps around midnight). */
export const tfmt = (v: number): string => {
  const w = ((v % 1440) + 1440) % 1440;
  const h = Math.floor(w / 60);
  const mm = w % 60;
  return `${h % 12 || 12}:${String(mm).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};

/** 'MM/DD/YYYY' (or M/D/YYYY, or YYYY-MM-DD) -> DateStr, or null when it isn't a real date. */
export const parseUS = (s: string): DateStr | null => {
  const t = s.trim();
  if (isValidDate(t)) return t;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  if (!m) return null;
  const out = `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return isValidDate(out) ? out : null;
};

export const fmtUS = (s: DateStr) => {
  const [y, m, d] = s.split('-');
  return `${m}/${d}/${y}`;
};
