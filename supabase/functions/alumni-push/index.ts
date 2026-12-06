// alumni-push: push notifications for the alumni community.
//   POST { kind: "post" | "event" | "reply", id } with a program manager's session (the partner portal calls this
//   right after posting an update, creating an event, or replying to an alum).
//   → { sent, skipped, errors }
//
// Rules (the same ones the app's reminders follow):
//  - Each item is pushed once (pushed_at), and only to the people it's for: everyone enrolled in that program's
//    audience for updates and events, the one alum for a reply.
//  - Respects each person's settings: notifications on, the "Alumni community" switch, quiet hours in their time
//    zone, and discreet text (the default), which never mentions recovery, the program or the message.
//  - Updates and events: at most one alumni push a day per person, and none on a day they reported a return to
//    use. Replies (a person writing to them) still come through, up to three a day.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const APP_NAME = "Year One";
const EXPO_URL = "https://exp.host/--/api/v2/push/send";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Prefs = { owner_id: string; enabled: boolean; discreet: boolean; timezone: string; quiet_start: string; quiet_end: string; kinds: Record<string, boolean> };

/** The local date (YYYY-MM-DD) and minutes past midnight in a time zone. */
function localNow(tz: string): { day: string; min: number } {
  let parts: Record<string, string>;
  try {
    parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date()).map((x) => [x.type, x.value]));
  } catch {
    return localNow("America/Los_Angeles");
  }
  return { day: `${parts.year}-${parts.month}-${parts.day}`, min: Number(parts.hour) * 60 + Number(parts.minute) };
}
const hm = (t: string) => { const [h, m] = (t || "0:0").split(":").map(Number); return h * 60 + m; };
function inQuiet(min: number, start: string, end: string) {
  const a = hm(start), b = hm(end);
  if (a === b) return false;
  return a < b ? min >= a && min < b : min >= a || min < b;
}

async function sendExpo(messages: { to: string; body: string; data: Record<string, string> }[]) {
  let ok = 0, errors = 0;
  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100).map((m) => ({ to: m.to, title: APP_NAME, body: m.body, sound: "default", data: m.data }));
    const res = await fetch(EXPO_URL, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(batch) });
    const out = await res.json().catch(() => ({}));
    const data = (out?.data ?? []) as { status: string; details?: { error?: string }; message?: string }[];
    data.forEach((t) => { if (t.status === "ok") ok++; else { errors++; console.error("expo push error", t.details?.error ?? "", t.message ?? ""); } });
    if (!data.length) { errors += batch.length; console.error("expo push failed", JSON.stringify(out).slice(0, 300)); }
    const gone = batch.filter((_, j) => data[j]?.details?.error === "DeviceNotRegistered").map((b) => b.to);
    if (gone.length) await db.from("push_tokens").delete().in("token", gone);
  }
  return { ok, errors };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: me } = await db.auth.getUser(jwt);
    if (!me?.user) return json({ error: "Sign in again." }, 401);
    const p = await req.json().catch(() => ({}));
    const kind = String(p?.kind ?? "");
    const id = String(p?.id ?? "");
    if (!["post", "event", "reply"].includes(kind) || !UUID.test(id)) return json({ error: "Bad request." }, 400);

    // Claim the item (once only) and find its center.
    const table = kind === "post" ? "org_posts" : kind === "event" ? "org_events" : "org_dms";
    const { data: item } = await db.from(table).select("*").eq("id", id).maybeSingle();
    if (!item) return json({ error: "Not found." }, 404);
    let orgId: string = item.org_id;
    let memberIds: string[] = [];
    if (kind === "reply") {
      if (!item.from_staff) return json({ error: "Only replies from staff are pushed." }, 400);
      const { data: m } = await db.from("org_members").select("id, org_id, identified, left_at").eq("id", item.member_id).maybeSingle();
      if (!m || m.left_at || !m.identified) return json({ sent: 0, skipped: 1, errors: 0 });
      orgId = m.org_id;
      memberIds = [m.id];
    }
    // Only a manager of this center (or a Year One admin) can trigger it.
    const [{ data: staff }, { data: admin }] = await Promise.all([
      db.from("org_staff").select("role").eq("org_id", orgId).eq("user_id", me.user.id).maybeSingle(),
      db.from("admins").select("user_id").eq("user_id", me.user.id).maybeSingle(),
    ]);
    if (!admin && staff?.role !== "manager") return json({ error: "Not allowed." }, 403);
    const { data: claimed } = await db.from(table).update({ pushed_at: new Date().toISOString() }).eq("id", id).is("pushed_at", null).select("id");
    if (!claimed?.length) return json({ sent: 0, skipped: 0, errors: 0, already: true });
    if (kind === "event" && item.cancelled) return json({ sent: 0, skipped: 0, errors: 0 });

    // Who it's for.
    if (kind !== "reply") {
      let q = db.from("org_members").select("id").eq("org_id", orgId).is("left_at", null);
      if (item.program_id) q = q.eq("program_id", item.program_id);
      const { data: ms } = await q;
      memberIds = (ms ?? []).map((m) => m.id);
      if (item.group_id) {
        const { data: gm } = await db.from("org_group_members").select("member_id").eq("group_id", item.group_id);
        const inGroup = new Set((gm ?? []).map((x) => x.member_id));
        memberIds = memberIds.filter((x) => inGroup.has(x));
      }
    }
    if (!memberIds.length) return json({ sent: 0, skipped: 0, errors: 0 });
    const { data: members } = await db.from("org_members").select("id, user_id").in("id", memberIds);
    const users = (members ?? []).map((m) => m.user_id);
    const [{ data: prefs }, { data: tokens }, { data: org }] = await Promise.all([
      db.from("notification_prefs").select("owner_id, enabled, discreet, timezone, quiet_start, quiet_end, kinds").in("owner_id", users),
      db.from("push_tokens").select("owner_id, token").in("owner_id", users),
      db.from("orgs").select("name, short_name").eq("id", orgId).maybeSingle(),
    ]);
    const P = new Map((prefs ?? []).map((x: Prefs) => [x.owner_id, x]));
    const orgName = org?.short_name || org?.name || "Your program";

    const messages: { to: string; body: string; data: Record<string, string> }[] = [];
    let skipped = 0;
    for (const uid of users) {
      const pr: Prefs = P.get(uid) ?? { owner_id: uid, enabled: true, discreet: true, timezone: "America/Los_Angeles", quiet_start: "22:00", quiet_end: "07:00", kinds: {} };
      const mine = (tokens ?? []).filter((t) => t.owner_id === uid);
      if (!mine.length || !pr.enabled || pr.kinds?.alumni === false) { skipped++; continue; }
      const now = localNow(pr.timezone);
      if (inQuiet(now.min, pr.quiet_start, pr.quiet_end)) { skipped++; continue; }
      if (kind !== "reply") {
        // No updates on a day they reported a return to use.
        const { data: ci } = await db.from("checkins").select("sober").eq("owner_id", uid).eq("day", now.day).maybeSingle();
        if (ci && ci.sober === false) { skipped++; continue; }
        const { error } = await db.from("notification_log").insert({ owner_id: uid, kind: "alumni_update", local_day: now.day });
        if (error) { skipped++; continue; } // already had one today
      } else {
        let logged = false;
        for (const k of ["alumni_reply_1", "alumni_reply_2", "alumni_reply_3"]) {
          const { error } = await db.from("notification_log").insert({ owner_id: uid, kind: k, local_day: now.day });
          if (!error) { logged = true; break; }
        }
        if (!logged) { skipped++; continue; }
      }
      const when = kind === "event" ? new Date(item.starts_at).toLocaleString("en-US", { timeZone: pr.timezone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
      const body = pr.discreet
        ? (kind === "reply" ? "You have a new message." : "Something new is waiting for you.")
        : kind === "reply" ? `New message from ${item.sender_label || orgName}.`
        : kind === "event" ? `${orgName} alumni: ${item.title}, ${when}.`
        : `${orgName} alumni: ${item.title}`;
      const tab = kind === "reply" ? "messages" : kind === "event" ? "events" : "updates";
      mine.forEach((t) => messages.push({ to: t.token, body: body.slice(0, 178), data: { go: "alumni", tab } }));
    }
    const r = messages.length ? await sendExpo(messages) : { ok: 0, errors: 0 };
    return json({ sent: r.ok, skipped, errors: r.errors });
  } catch (e) {
    console.error("alumni-push failed", e instanceof Error ? e.message : e);
    return json({ error: "Something went wrong." }, 500);
  }
});
