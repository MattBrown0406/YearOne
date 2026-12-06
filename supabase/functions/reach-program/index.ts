// reach-program: when an alum uses "Reach my program" in Support, notify the program's managers who have the
// Year One app on their phone.
//   POST { id } (the message id alumni_message returned) with the alum's own session → { sent }
//
// - Only the alum who wrote the message can trigger it, only for a message marked urgent, and only once (pushed_at).
// - At most one notification an hour per alum.
// - Staff notification settings apply: notifications on, and their quiet hours (the alum is told the program
//   isn't watching around the clock, and Support always shows 988 and 911 first).
// - The lock-screen text never says who wrote or what about.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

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

function localMin(tz: string): number {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date()).map((x) => [x.type, x.value]));
    return Number(p.hour) * 60 + Number(p.minute);
  } catch {
    return localMin("America/Los_Angeles");
  }
}
const hm = (t: string) => { const [h, m] = (t || "0:0").split(":").map(Number); return h * 60 + m; };
const inQuiet = (min: number, a0: string, b0: string) => { const a = hm(a0), b = hm(b0); if (a === b) return false; return a < b ? min >= a && min < b : min >= a || min < b; };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: me } = await db.auth.getUser(jwt);
    if (!me?.user) return json({ error: "Sign in again." }, 401);
    const p = await req.json().catch(() => ({}));
    const id = String(p?.id ?? "");
    if (!UUID.test(id)) return json({ error: "Bad request." }, 400);

    const { data: dm } = await db.from("org_dms").select("id, member_id, from_staff, urgent, sender_id, pushed_at").eq("id", id).maybeSingle();
    if (!dm || dm.from_staff || !dm.urgent || dm.sender_id !== me.user.id) return json({ error: "Not found." }, 404);
    // At most one staff notification an hour per alum: more messages still go to the top of the inbox.
    const { data: recent } = await db.from("org_dms").select("id").eq("member_id", dm.member_id).eq("urgent", true).neq("id", id)
      .gt("pushed_at", new Date(Date.now() - 3600e3).toISOString()).limit(1);
    // Claim it either way (so it's never pushed twice). A message that isn't pushed gets the epoch, so it doesn't
    // count as a recent notification itself.
    const { data: claimed } = await db.from("org_dms").update({ pushed_at: recent?.length ? new Date(0).toISOString() : new Date().toISOString() })
      .eq("id", id).is("pushed_at", null).select("id");
    if (!claimed?.length) return json({ sent: 0, already: true });
    if (recent?.length) return json({ sent: 0, recent: true });
    const { data: m } = await db.from("org_members").select("org_id, left_at").eq("id", dm.member_id).maybeSingle();
    if (!m || m.left_at) return json({ sent: 0 });

    const { data: staff } = await db.from("org_staff").select("user_id").eq("org_id", m.org_id).eq("role", "manager");
    const users = (staff ?? []).map((s) => s.user_id);
    if (!users.length) return json({ sent: 0 });
    const [{ data: prefs }, { data: tokens }] = await Promise.all([
      db.from("notification_prefs").select("owner_id, enabled, timezone, quiet_start, quiet_end").in("owner_id", users),
      db.from("push_tokens").select("owner_id, token").in("owner_id", users),
    ]);
    const P = new Map((prefs ?? []).map((x) => [x.owner_id, x]));
    const to = (tokens ?? []).filter((t) => {
      const pr = P.get(t.owner_id);
      if (pr && !pr.enabled) return false;
      return !pr || !inQuiet(localMin(pr.timezone), pr.quiet_start, pr.quiet_end);
    }).map((t) => t.token);
    if (!to.length) return json({ sent: 0 });

    const batch = to.slice(0, 100).map((t) => ({ to: t, title: "Year One", body: "An alum asked to hear from your team. Open the partner portal.", sound: "default", data: { go: "partners" } }));
    const res = await fetch(EXPO_URL, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(batch) });
    const out = await res.json().catch(() => ({}));
    const data = (out?.data ?? []) as { status: string; details?: { error?: string } }[];
    const gone = batch.filter((_, j) => data[j]?.details?.error === "DeviceNotRegistered").map((b) => b.to);
    if (gone.length) await db.from("push_tokens").delete().in("token", gone);
    return json({ sent: data.filter((d) => d.status === "ok").length });
  } catch (e) {
    console.error("reach-program failed", e instanceof Error ? e.message : e);
    return json({ error: "Something went wrong." }, 500);
  }
});
