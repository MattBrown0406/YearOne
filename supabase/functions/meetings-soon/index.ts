// meetings-soon: online meetings that start in the next few minutes, for "find me a meeting" in Ride it out.
//   POST { fellowship: "na", within?: minutes (1–180, default 30) } with the member's session.
//   → { meetings: [{ name, start (ISO), minutes, url, phone, notes }], source }
//
// Source: Virtual NA's BMLT server (public). Its times are local to each meeting's time zone, so the next start
// is worked out here. AA's online directory turns away cloud servers, so the app asks it from the phone
// (mobile/src/lib/meetings.ts). Other fellowships publish no machine-readable list; the app opens their
// official finders instead.
// Results are cached for a few minutes per fellowship, so a busy evening doesn't hammer the directories.

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const NA_URL = "https://bmlt.virtual-na.org/main_server/client_interface/json/";
const CACHE_MS = 5 * 60_000;
const UA = { "User-Agent": "YearOne/1.0 (online meeting finder)", Accept: "application/json" };
const TIMEOUT_MS = 12_000;

type Meeting = { name: string; start: string; url: string; phone: string; notes: string; lang: string };
const cache = new Map<string, { at: number; list: Meeting[] }>();

const clean = (v: unknown, max = 300) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const isLink = (u: string) => /^https:\/\/\S+$/i.test(u);

// ---------- NA (Virtual NA, BMLT) ----------
/** The UTC instant of a wall-clock time in a time zone. */
function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, tz: string): Date {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const offset = (at: number) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
        .formatToParts(new Date(at)).map((x) => [x.type, x.value]),
    );
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - at;
  };
  const first = guess - offset(guess);
  return new Date(guess - offset(first));
}

/** The next start (from 5 minutes ago) of a weekly meeting: weekday 1 = Sunday … 7 = Saturday, local to tz. */
function nextStart(weekday: number, hhmm: string, tz: string, now: number): Date | null {
  const [h, mi] = hhmm.split(":").map(Number);
  if (!(weekday >= 1 && weekday <= 7) || Number.isNaN(h) || Number.isNaN(mi)) return null;
  let parts: Record<string, string>;
  try {
    parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" })
        .formatToParts(new Date(now)).map((x) => [x.type, x.value]),
    );
  } catch { return null; }
  const today = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday) + 1;
  for (const add of [0, 1, -1]) {
    const days = ((weekday - today + 7) % 7) + (add === 1 ? 7 : add === -1 ? -7 : 0);
    const base = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day + days));
    const t = zonedToUtc(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), h, mi, tz);
    if (t.getTime() >= now - 5 * 60_000 && t.getTime() < now + 7 * 864e5) return t;
  }
  return null;
}

async function naMeetings(): Promise<Meeting[]> {
  const q = new URLSearchParams({
    switcher: "GetSearchResults",
    venue_types: "2",
    data_field_key: "meeting_name,weekday_tinyint,start_time,time_zone,virtual_meeting_link,virtual_meeting_additional_info,phone_meeting_number,comments,lang_enum,published",
  });
  const r = await fetch(`${NA_URL}?${q}`, { headers: UA, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error(`na ${r.status}`);
  const rows = await r.json();
  if (!Array.isArray(rows)) return [];
  const now = Date.now();
  const out: Meeting[] = [];
  for (const m of rows) {
    if (m.published === "0") continue;
    const url = clean(m.virtual_meeting_link, 600);
    if (!isLink(url)) continue;
    const start = nextStart(Number(m.weekday_tinyint), String(m.start_time ?? ""), clean(m.time_zone, 60) || "UTC", now);
    if (!start) continue;
    out.push({
      name: clean(m.meeting_name, 120),
      start: start.toISOString(),
      url,
      phone: clean(m.phone_meeting_number, 60),
      notes: clean([m.virtual_meeting_additional_info, m.comments].filter(Boolean).join(" "), 300),
      lang: clean(m.lang_enum, 20).toLowerCase(),
    });
  }
  return out;
}

const SOURCES: Record<string, { load: () => Promise<Meeting[]>; source: string }> = {
  na: { load: naMeetings, source: "Virtual NA" },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const p = await req.json().catch(() => ({}));
    const f = String(p?.fellowship ?? "");
    const src = SOURCES[f];
    if (!src) return json({ error: "Unknown fellowship." }, 400);
    const within = Math.max(1, Math.min(180, Math.round(Number(p?.within ?? 30)) || 30));

    let hit = cache.get(f);
    if (!hit || Date.now() - hit.at > CACHE_MS) {
      hit = { at: Date.now(), list: await src.load() };
      cache.set(f, hit);
    }
    const now = Date.now();
    const seen = new Set<string>();
    const soon = hit.list
      .map((m) => ({ ...m, minutes: Math.round((Date.parse(m.start) - now) / 60_000) }))
      // Starting now (up to two minutes ago) through the end of the window.
      .filter((m) => m.minutes >= -2 && m.minutes <= within)
      .filter((m) => { const k = m.url; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => a.minutes - b.minutes);
    // The app is in English: English meetings (or ones with no language given) first, others only if there are none.
    const english = soon.filter((m) => !m.lang || /(^|,)en/.test(m.lang));
    const meetings = (english.length ? english : soon).slice(0, 10).map(({ lang: _lang, ...m }) => m);
    return json({ meetings, source: src.source });
  } catch (e) {
    console.error("meetings-soon failed", e instanceof Error ? `${e.name}: ${e.message}` : e);
    return json({ error: "The meeting directory didn't answer. Try again in a minute." }, 502);
  }
});
