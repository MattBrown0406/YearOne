// admin: the admin portal's server side. Every call is checked against the caller's role first.
//   POST { action, ...params } with the caller's session (Authorization: Bearer <access token>)
// Moderators (and admins) can review Pass it on notes and reports. A suspension lasts 24 hours and records a
// strike; the member sees the message that broke the standards when they return. Only admins can see and manage members,
// change roles, and read the audit log. Every change is written to admin_audit.
// Member views show account details only (email, name, region, activity), never recovery data.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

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

type Role = "admin" | "moderator" | "member";
const SUSPENSION = "24h"; // Community Standards: a first violation suspends for 24 hours; a second means deletion

async function roleOf(uid: string): Promise<Role> {
  const [a, m] = await Promise.all([
    db.from("admins").select("user_id").eq("user_id", uid).maybeSingle(),
    db.from("moderators").select("user_id").eq("user_id", uid).maybeSingle(),
  ]);
  return a.data ? "admin" : m.data ? "moderator" : "member";
}

async function allUsers() {
  const out: { id: string; email?: string; created_at: string; last_sign_in_at?: string | null; banned_until?: string | null }[] = [];
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    out.push(...data.users.map((u) => ({ id: u.id, email: u.email, created_at: u.created_at, last_sign_in_at: u.last_sign_in_at, banned_until: (u as { banned_until?: string }).banned_until ?? null })));
    if (data.users.length < 1000) break;
  }
  return out;
}

async function emailOf(uid: string) {
  const { data } = await db.auth.admin.getUserById(uid);
  return data?.user?.email ?? "";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: me, error: meErr } = await db.auth.getUser(jwt);
    if (meErr || !me?.user) return json({ error: "Sign in again." }, 401);
    const uid = me.user.id;
    const myEmail = me.user.email ?? "";
    const role = await roleOf(uid);
    const p = await req.json().catch(() => ({}));
    const action = String(p.action ?? "");

    if (action === "whoami") return json({ role, email: myEmail });
    if (role === "member") return json({ error: "You don't have access to the admin portal." }, 403);
    const isAdmin = role === "admin";
    const needAdmin = () => { if (!isAdmin) throw new HttpError(403, "Only admins can do that."); };
    const audit = (a: string, x: { user?: string; email?: string; note?: string; detail?: Record<string, unknown> }) =>
      db.from("admin_audit").insert({ actor_id: uid, actor_email: myEmail, action: a, target_user: x.user ?? null, target_email: x.email ?? "", target_note: x.note ?? null, detail: x.detail ?? {} });

    switch (action) {
      case "overview": {
        const counts: Record<string, number> = {};
        const q = async (k: string, f: () => PromiseLike<{ count: number | null }>) => { counts[k] = (await f()).count ?? 0; };
        const users = await allUsers();
        const since = Date.now() - 7 * 864e5;
        counts.members = users.length;
        counts.new_7d = users.filter((u) => Date.parse(u.created_at) > since).length;
        counts.active_7d = users.filter((u) => u.last_sign_in_at && Date.parse(u.last_sign_in_at) > since).length;
        counts.suspended = users.filter((u) => u.banned_until && Date.parse(u.banned_until) > Date.now()).length;
        await Promise.all([
          q("notes_pending", () => db.from("community_notes").select("id", { count: "exact", head: true }).eq("status", "pending")),
          q("notes_approved", () => db.from("community_notes").select("id", { count: "exact", head: true }).eq("status", "approved")),
          q("reports_open", () => db.from("community_note_reports").select("id", { count: "exact", head: true }).eq("status", "open")),
          q("contributors", () => db.from("contributors").select("id", { count: "exact", head: true })),
          q("messages_from_people", () => db.from("postcards").select("id", { count: "exact", head: true })),
        ]);
        return json({ counts });
      }

      case "members": {
        needAdmin();
        const users = await allUsers();
        const ids = users.map((u) => u.id);
        const [profiles, admins, mods, status, notes, reported, strikes] = await Promise.all([
          db.from("profiles").select("id, first_name, region").in("id", ids),
          db.from("admins").select("user_id"),
          db.from("moderators").select("user_id"),
          db.from("member_status").select("user_id, suspended, reason"),
          db.from("community_notes").select("author_id"),
          db.from("community_note_reports").select("note_id, community_notes!inner(author_id)").eq("status", "open"),
          db.from("member_strikes").select("user_id"),
        ]);
        const strikeCount = new Map<string, number>();
        (strikes.data ?? []).forEach((x) => strikeCount.set(x.user_id, (strikeCount.get(x.user_id) ?? 0) + 1));
        const pf = new Map((profiles.data ?? []).map((x) => [x.id, x]));
        const A = new Set((admins.data ?? []).map((x) => x.user_id));
        const M = new Set((mods.data ?? []).map((x) => x.user_id));
        const S = new Map((status.data ?? []).map((x) => [x.user_id, x]));
        const noteCount = new Map<string, number>();
        (notes.data ?? []).forEach((n) => noteCount.set(n.author_id, (noteCount.get(n.author_id) ?? 0) + 1));
        const repCount = new Map<string, number>();
        (reported.data ?? []).forEach((r) => {
          const a = (r as unknown as { community_notes: { author_id: string } }).community_notes.author_id;
          repCount.set(a, (repCount.get(a) ?? 0) + 1);
        });
        const q = String(p.q ?? "").trim().toLowerCase();
        const members = users
          .map((u) => ({
            id: u.id,
            email: u.email ?? "",
            first_name: pf.get(u.id)?.first_name ?? "",
            region: pf.get(u.id)?.region ?? "",
            joined: u.created_at,
            last_sign_in: u.last_sign_in_at ?? null,
            role: (A.has(u.id) ? "admin" : M.has(u.id) ? "moderator" : "member") as Role,
            suspended: !!(u.banned_until && Date.parse(u.banned_until) > Date.now()),
            suspend_reason: S.get(u.id)?.reason ?? "",
            notes_sent: noteCount.get(u.id) ?? 0,
            open_reports: repCount.get(u.id) ?? 0,
            strikes: strikeCount.get(u.id) ?? 0,
          }))
          .filter((m) => !q || m.email.toLowerCase().includes(q) || m.first_name.toLowerCase().includes(q))
          .sort((a, b) => b.open_reports - a.open_reports || b.joined.localeCompare(a.joined));
        return json({ members });
      }

      case "suspend":
      case "restore": {
        needAdmin();
        const target = String(p.user_id ?? "");
        if (!target) throw new HttpError(400, "Choose a member.");
        if (target === uid) throw new HttpError(400, "You can't suspend your own account.");
        if (action === "suspend" && (await roleOf(target)) === "admin") throw new HttpError(400, "Remove their admin role first.");
        const reason = String(p.reason ?? "").slice(0, 300);
        const { error } = await db.auth.admin.updateUserById(target, { ban_duration: action === "suspend" ? SUSPENSION : "none" });
        if (error) throw error;
        // A suspension is a strike: keep a copy of the message that broke the standards, to show them on return.
        let strikes = 0;
        if (action === "suspend") {
          const noteId = p.note_id ? String(p.note_id) : null;
          const { data: n } = noteId ? await db.from("community_notes").select("body").eq("id", noteId).maybeSingle() : { data: null };
          await db.from("member_strikes").insert({ user_id: target, note_id: noteId, note_body: n?.body ?? "", reason, created_by: uid });
          const { count } = await db.from("member_strikes").select("id", { count: "exact", head: true }).eq("user_id", target);
          strikes = count ?? 1;
        }
        await db.from("member_status").upsert({ user_id: target, suspended: action === "suspend", reason: action === "suspend" ? reason : "", updated_by: uid, updated_at: new Date().toISOString() });
        // A suspended member's Pass it on notes stop reaching anyone.
        let hidden = 0;
        if (action === "suspend" && p.hide_notes !== false) {
          const { data } = await db.from("community_notes").update({ status: "hidden", review_note: "Author suspended", reviewed_by: uid, reviewed_at: new Date().toISOString() }).eq("author_id", target).neq("status", "hidden").select("id");
          hidden = data?.length ?? 0;
        }
        await audit(action, { user: target, email: await emailOf(target), note: p.note_id ? String(p.note_id) : undefined, detail: { reason, notes_hidden: hidden, strikes } });
        return json({ ok: true, notes_hidden: hidden, strikes });
      }

      case "delete_member": {
        needAdmin();
        const target = String(p.user_id ?? "");
        if (!target) throw new HttpError(400, "Choose a member.");
        if (target === uid) throw new HttpError(400, "You can't delete your own account here.");
        if ((await roleOf(target)) === "admin") throw new HttpError(400, "Remove their admin role first.");
        const email = await emailOf(target);
        for (let i = 0; i < 50; i++) {
          const { data: files } = await db.storage.from("postcard-audio").list(target, { limit: 100 });
          if (!files?.length) break;
          await db.storage.from("postcard-audio").remove(files.map((f) => `${target}/${f.name}`));
        }
        const { error } = await db.auth.admin.deleteUser(target);
        if (error) throw error;
        await audit("delete_member", { user: target, email, detail: { reason: String(p.reason ?? "").slice(0, 300) } });
        return json({ ok: true });
      }

      case "set_role": {
        needAdmin();
        const target = String(p.user_id ?? "");
        const to = String(p.role ?? "") as Role;
        if (!["admin", "moderator", "member"].includes(to)) throw new HttpError(400, "Unknown role.");
        if (target === uid && to !== "admin") throw new HttpError(400, "You can't remove your own admin role.");
        await db.from("admins").delete().eq("user_id", target);
        await db.from("moderators").delete().eq("user_id", target);
        if (to === "admin") await db.from("admins").insert({ user_id: target });
        if (to === "moderator") await db.from("moderators").insert({ user_id: target });
        await audit("set_role", { user: target, email: await emailOf(target), detail: { role: to } });
        return json({ ok: true });
      }

      case "notes": {
        const st = ["pending", "approved", "hidden"].includes(p.status) ? p.status : "pending";
        const { data, error } = await db
          .from("community_notes")
          .select("id, author_id, body, signer, region, days_sober, status, screen_flags, review_note, created_at, reviewed_at")
          .eq("status", st)
          .order("created_at", { ascending: st === "pending" })
          .limit(200);
        if (error) throw error;
        const rows = data ?? [];
        const emails = isAdmin ? await Promise.all(rows.map((r) => emailOf(r.author_id))) : [];
        return json({
          notes: rows.map((r, i) => ({ ...r, author_id: isAdmin ? r.author_id : null, author_email: isAdmin ? emails[i] : "", own: r.author_id === uid })),
        });
      }

      case "moderate_note": {
        const id = String(p.id ?? "");
        const to = String(p.status ?? "");
        if (!["approved", "hidden"].includes(to)) throw new HttpError(400, "Approve or hide.");
        const { data: n } = await db.from("community_notes").select("author_id").eq("id", id).maybeSingle();
        if (!n) throw new HttpError(404, "Note not found.");
        if (n.author_id === uid) throw new HttpError(400, "Someone else has to review your own note.");
        const { error } = await db.from("community_notes").update({ status: to, reviewed_by: uid, reviewed_at: new Date().toISOString(), review_note: String(p.note ?? "").slice(0, 200) }).eq("id", id);
        if (error) throw error;
        await audit(to === "approved" ? "approve_note" : "hide_note", { note: id, detail: { note: p.note ?? "" } });
        return json({ ok: true });
      }

      case "reports": {
        const st = ["open", "dismissed", "actioned"].includes(p.status) ? p.status : "open";
        const { data, error } = await db
          .from("community_note_reports")
          .select("id, note_id, reason, status, created_at, community_notes!inner(id, author_id, body, signer, region, days_sober, status, created_at)")
          .eq("status", st)
          .order("created_at", { ascending: false })
          .limit(500);
        if (error) throw error;
        type Row = { note_id: string; reason: string; created_at: string; community_notes: { author_id: string; body: string; signer: string; region: string; days_sober: number; status: string; created_at: string } };
        const groups = new Map<string, { note_id: string; body: string; signer: string; region: string; days_sober: number; note_status: string; author_id: string; reasons: Record<string, number>; count: number; last: string }>();
        (data as unknown as Row[]).forEach((r) => {
          const g = groups.get(r.note_id) ?? { note_id: r.note_id, body: r.community_notes.body, signer: r.community_notes.signer, region: r.community_notes.region, days_sober: r.community_notes.days_sober, note_status: r.community_notes.status, author_id: r.community_notes.author_id, reasons: {}, count: 0, last: r.created_at };
          g.reasons[r.reason] = (g.reasons[r.reason] ?? 0) + 1;
          g.count++;
          if (r.created_at > g.last) g.last = r.created_at;
          groups.set(r.note_id, g);
        });
        const list = [...groups.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
        const emails = isAdmin ? await Promise.all(list.map((g) => emailOf(g.author_id))) : [];
        const { data: sk } = await db.from("member_strikes").select("user_id").in("user_id", list.map((g) => g.author_id));
        const strikesOf = (id: string) => (sk ?? []).filter((x) => x.user_id === id).length;
        return json({ reports: list.map((g, i) => ({ ...g, author_id: isAdmin ? g.author_id : null, author_email: isAdmin ? emails[i] : "", author_strikes: isAdmin ? strikesOf(g.author_id) : 0 })) });
      }

      case "resolve_reports": {
        const noteId = String(p.note_id ?? "");
        const to = p.resolution === "actioned" ? "actioned" : "dismissed";
        if (p.hide_note) {
          await db.from("community_notes").update({ status: "hidden", review_note: "Hidden after review of reports", reviewed_by: uid, reviewed_at: new Date().toISOString() }).eq("id", noteId);
        } else if (p.restore_note) {
          await db.from("community_notes").update({ status: "approved", review_note: "Reports reviewed: kept", reviewed_by: uid, reviewed_at: new Date().toISOString() }).eq("id", noteId);
        }
        const { error } = await db.from("community_note_reports").update({ status: to, resolved_by: uid, resolved_at: new Date().toISOString() }).eq("note_id", noteId).eq("status", "open");
        if (error) throw error;
        await audit(`reports_${to}`, { note: noteId, detail: { hide_note: !!p.hide_note, restore_note: !!p.restore_note } });
        return json({ ok: true });
      }

      case "pending": {
        // A light check for the "waiting for you" notice in the app.
        const [n, r] = await Promise.all([
          db.from("community_notes").select("id", { count: "exact", head: true }).eq("status", "pending"),
          db.from("community_note_reports").select("note_id").eq("status", "open"),
        ]);
        return json({ notes_pending: n.count ?? 0, reports_open: new Set((r.data ?? []).map((x) => x.note_id)).size });
      }

      case "settings": {
        const { data } = await db.from("app_settings").select("key, value");
        const v = Object.fromEntries((data ?? []).map((x) => [x.key, x.value]));
        return json({ settings: { report_hide_threshold: Number(v.report_hide_threshold ?? 1) } });
      }

      case "set_setting": {
        needAdmin();
        if (p.key !== "report_hide_threshold") throw new HttpError(400, "Unknown setting.");
        const n = Math.round(Number(p.value));
        if (!Number.isFinite(n) || n < 1 || n > 20) throw new HttpError(400, "Choose a number from 1 to 20.");
        const { error } = await db.from("app_settings").upsert({ key: p.key, value: n, updated_by: uid, updated_at: new Date().toISOString() });
        if (error) throw error;
        await audit("set_setting", { detail: { key: p.key, value: n } });
        return json({ ok: true });
      }

      case "audit": {
        needAdmin();
        const { data, error } = await db.from("admin_audit").select("*").order("created_at", { ascending: false }).limit(300);
        if (error) throw error;
        return json({ audit: data ?? [] });
      }
    }
    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error("admin failed", e instanceof Error ? e.message : e);
    return json({ error: "Something went wrong. Try again." }, 500);
  }
});

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
