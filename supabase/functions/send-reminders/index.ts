// send-reminders: push reminders through Expo's push service.
//
// Called two ways (the gateway verifies the JWT first):
//   - by a scheduled job every 15 minutes with the service-role key: sends whatever is due right now
//     for everyone, in each person's own time zone, and logs it so nothing is sent twice in a day.
//   - by a signed-in member, with JSON { "action": "preview" } to see today's reminders, or
//     { "action": "test" } to send a test notification to their own devices.
//
// Rules: discreet text by default (never mentions recovery or substances on the lock screen),
// quiet hours, at most 4 a day, no guilt or streak threats, and nothing on a day the person
// reported a return to use. Dose, meeting and hard-date reminders need plan data that isn't in
// the database yet; they are scheduled on the device for now.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const APP_NAME = "Year One";
const WINDOW_MIN = 15;
const DAILY_CAP = 4;
const MILESTONES = [30, 60, 90, 180, 270, 365];
const EXPO_URL = "https://exp.host/--/api/v2/push/send";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

type Prefs = {
  owner_id: string; enabled: boolean; discreet: boolean; timezone: string;
  morning_time: string; evening_time: string; quiet_start: string; quiet_end: string;
  kinds: Record<string, boolean>;
};
type Msg = { kind: string; at: number; body: string; go: string };

const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const fmtTime = (m: number) => `${(Math.floor(m / 60) % 12) || 12}:${String(m % 60).padStart(2, "0")} ${m < 720 ? "am" : "pm"}`;

function localNow(tz: string, now = new Date()) {
  let parts: Record<string, string>;
  try {
    parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
      timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(now).map((p) => [p.type, p.value]));
  } catch {
    return localNow("America/Los_Angeles", now);
  }
  return { day: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}
const inQuiet = (m: number, p: Prefs) => {
  const a = toMin(p.quiet_start), b = toMin(p.quiet_end);
  return a < b ? m >= a && m < b : m >= a || m < b;
};
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);

// Everything this person would get today, in time order.
async function scheduleFor(p: Prefs, localDay: string) {
  const [{ data: prof }, { data: checks }] = await Promise.all([
    db.from("profiles").select("first_name, sober_date").eq("id", p.owner_id).maybeSingle(),
    db.from("checkins").select("day, sober").eq("owner_id", p.owner_id).order("day", { ascending: false }).limit(4),
  ]);
  const name = prof?.first_name?.trim() || "friend";
  const today = (checks ?? []).find((c) => c.day === localDay);
  if (!p.enabled || (today && !today.sober)) return [] as Msg[];

  const K = p.kinds ?? {}, D = p.discreet, out: Msg[] = [];
  const last = (checks ?? [])[0]?.day;
  const quiet = K.quiet !== false && (!last || daysBetween(last, localDay) >= 3);
  const morning = toMin(p.morning_time), evening = toMin(p.evening_time);

  if (quiet) out.push({ kind: "quiet", at: morning, body: `Thinking of you, ${name}. One tap to check in.`, go: "today" });
  else if (K.morning !== false) {
    out.push({ kind: "morning", at: morning, go: "today",
      body: D ? `Good morning, ${name}. Today's plan is ready.` : `Good morning, ${name}. Check in and see today's plan.` });
  }
  if (K.milestones !== false && prof?.sober_date) {
    const tomorrow = daysBetween(prof.sober_date, localDay) + 2; // sober date is day 1
    if (MILESTONES.includes(tomorrow)) {
      out.push({ kind: "milestone", at: evening, go: "today", body: D ? "Something good happens tomorrow." : `Tomorrow is day ${tomorrow}.` });
    }
  }
  if (K.evening !== false && !today) {
    out.push({ kind: "evening", at: evening, go: "today",
      body: D ? "A few things are left on today's plan." : "Check in and finish today's plan to keep the day." });
  }
  return out.filter((m) => !inQuiet(m.at, p)).sort((a, b) => a.at - b.at).slice(0, DAILY_CAP);
}

async function sendExpo(messages: { to: string; body: string; go: string }[]) {
  const tickets: unknown[] = [];
  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100).map((m) => ({ to: m.to, title: APP_NAME, body: m.body, sound: "default", data: { go: m.go } }));
    const res = await fetch(EXPO_URL, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(batch) });
    const out = await res.json().catch(() => ({}));
    const data = (out?.data ?? []) as { status: string; details?: { error?: string } }[];
    // Forget devices that uninstalled the app.
    const gone = batch.filter((_, j) => data[j]?.details?.error === "DeviceNotRegistered").map((b) => b.to);
    if (gone.length) await db.from("push_tokens").delete().in("token", gone);
    tickets.push(...(data.length ? data : [out]));
  }
  return tickets;
}

function jwtClaims(req: Request): { role?: string; sub?: string } {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  try {
    return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return {};
  }
}

Deno.serve(async (req) => {
  try {
    const claims = jwtClaims(req);

    // Scheduled run: everyone with something due in this 15-minute window.
    if (claims.role === "service_role") {
      const { data: prefs, error } = await db.from("notification_prefs").select("*").eq("enabled", true).limit(5000);
      if (error) throw error;
      let sent = 0;
      for (const p of (prefs ?? []) as Prefs[]) {
        const { day, minutes } = localNow(p.timezone);
        const due = (await scheduleFor(p, day)).filter((m) => minutes >= m.at && minutes < m.at + WINDOW_MIN);
        if (!due.length) continue;
        const { data: logged } = await db.from("notification_log").select("kind").eq("owner_id", p.owner_id).eq("local_day", day);
        const done = new Set((logged ?? []).map((l) => l.kind));
        const fresh = due.filter((m) => !done.has(m.kind)).slice(0, Math.max(0, DAILY_CAP - done.size));
        if (!fresh.length) continue;
        const { data: tokens } = await db.from("push_tokens").select("token").eq("owner_id", p.owner_id);
        if (!tokens?.length) continue;
        await sendExpo(fresh.flatMap((m) => tokens.map((t) => ({ to: t.token, body: m.body, go: m.go }))));
        await db.from("notification_log").upsert(fresh.map((m) => ({ owner_id: p.owner_id, kind: m.kind, local_day: day })), { onConflict: "owner_id,kind,local_day", ignoreDuplicates: true });
        sent += fresh.length;
      }
      return json({ ok: true, sent });
    }

    // A signed-in member: preview today, or send a test to their own devices.
    if (claims.role !== "authenticated" || !claims.sub) return json({ error: "Sign in first." }, 401);
    const body = await req.json().catch(() => ({}));
    const { data: p } = await db.from("notification_prefs").select("*").eq("owner_id", claims.sub).maybeSingle();
    if (!p) return json({ error: "No reminder settings yet." }, 404);
    if (body.action === "test") {
      const { data: tokens } = await db.from("push_tokens").select("token").eq("owner_id", claims.sub);
      if (!tokens?.length) return json({ error: "No devices registered for notifications." }, 404);
      const tickets = await sendExpo(tokens.map((t) => ({ to: t.token, body: "This is a test. Your reminders are working.", go: "today" })));
      return json({ ok: true, tickets });
    }
    const { day } = localNow(p.timezone);
    const today = await scheduleFor(p as Prefs, day);
    return json({ day, timezone: p.timezone, reminders: today.map((m) => ({ kind: m.kind, time: fmtTime(m.at), body: m.body })) });
  } catch (err) {
    console.error("send-reminders failed", err);
    return json({ error: "Something went wrong." }, 500);
  }
});
