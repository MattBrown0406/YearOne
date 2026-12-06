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
const PAGE = 1000; // PostgREST returns at most 1,000 rows per request

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function uuidParam(v: unknown, message: string): string {
  const s = String(v ?? "");
  if (!UUID.test(s)) throw new HttpError(400, message);
  return s;
}

/** Awaits a Supabase call and throws its error, so a failed write is never reported as done. */
async function must<T extends { error: unknown }>(q: PromiseLike<T>): Promise<T> {
  const r = await q;
  if (r.error) throw r.error;
  return r;
}

/** Every row of a select, a page at a time. */
// deno-lint-ignore no-explicit-any
async function selectAll<T>(make: () => any): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await make().range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return out;
  }
}

async function roleOf(uid: string): Promise<Role> {
  const [a, m] = await Promise.all([
    must(db.from("admins").select("user_id").eq("user_id", uid).maybeSingle()),
    must(db.from("moderators").select("user_id").eq("user_id", uid).maybeSingle()),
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

/** The sign-in account, or null if it doesn't exist. */
async function userOf(uid: string) {
  const { data, error } = await db.auth.admin.getUserById(uid);
  if (error || !data?.user) return null;
  return data.user as typeof data.user & { banned_until?: string | null };
}

async function emailOf(uid: string) {
  return (await userOf(uid))?.email ?? "";
}

/** Emails for many accounts, a few requests at a time (the auth server has a small connection pool). */
async function emailsOf(ids: string[]) {
  const unique = [...new Set(ids)];
  const out = new Map<string, string>();
  for (let i = 0; i < unique.length; i += 10) {
    const batch = unique.slice(i, i + 10);
    const emails = await Promise.all(batch.map(emailOf));
    batch.forEach((id, j) => out.set(id, emails[j]));
  }
  return out;
}

const isBanned = (u: { banned_until?: string | null } | null) => !!(u?.banned_until && Date.parse(u.banned_until) > Date.now());

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: me, error: meErr } = await db.auth.getUser(jwt);
    if (meErr || !me?.user) return json({ error: "Sign in again." }, 401);
    if (isBanned(me.user as { banned_until?: string | null })) return json({ error: "This account is suspended." }, 403);
    const uid = me.user.id;
    const myEmail = me.user.email ?? "";
    const role = await roleOf(uid);
    const raw = await req.json().catch(() => null);
    // deno-lint-ignore no-explicit-any
    const p: Record<string, any> = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const action = String(p.action ?? "");

    if (action === "whoami") return json({ role, email: myEmail });
    if (role === "member") return json({ error: "You don't have access to the admin portal." }, 403);
    const isAdmin = role === "admin";
    const needAdmin = () => { if (!isAdmin) throw new HttpError(403, "Only admins can do that."); };
    // Every change is logged. If the log can't be written, say so instead of reporting success.
    const audit = async (a: string, x: { user?: string; email?: string; note?: string; detail?: Record<string, unknown> }) => {
      const { error } = await db.from("admin_audit").insert({ actor_id: uid, actor_email: myEmail, action: a, target_user: x.user ?? null, target_email: x.email ?? "", target_note: x.note ?? null, detail: x.detail ?? {} });
      if (error) {
        console.error("admin audit write failed", a, error.message);
        throw new HttpError(500, "That was done, but it couldn't be written to the audit log. Tell the team.");
      }
    };

    switch (action) {
      case "overview": {
        const counts: Record<string, number> = {};
        const q = async (k: string, f: () => PromiseLike<{ count: number | null; error: unknown }>) => { counts[k] = (await must(f())).count ?? 0; };
        const users = await allUsers();
        const since = Date.now() - 7 * 864e5;
        counts.members = users.length;
        counts.new_7d = users.filter((u) => Date.parse(u.created_at) > since).length;
        counts.active_7d = users.filter((u) => u.last_sign_in_at && Date.parse(u.last_sign_in_at) > since).length;
        counts.suspended = users.filter((u) => isBanned(u)).length;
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
        // Whole tables, paged: an `.in(id, [...every member])` filter outgrows the URL limit, and a single select
        // stops at 1,000 rows.
        const [profiles, admins, mods, status, notes, reported, strikes] = await Promise.all([
          selectAll<{ id: string; first_name: string; region: string }>(() => db.from("profiles").select("id, first_name, region").order("id")),
          selectAll<{ user_id: string }>(() => db.from("admins").select("user_id").order("user_id")),
          selectAll<{ user_id: string }>(() => db.from("moderators").select("user_id").order("user_id")),
          selectAll<{ user_id: string; suspended: boolean; reason: string }>(() => db.from("member_status").select("user_id, suspended, reason").order("user_id")),
          selectAll<{ author_id: string }>(() => db.from("community_notes").select("author_id").order("id")),
          selectAll<{ community_notes: { author_id: string } }>(() => db.from("community_note_reports").select("note_id, community_notes!inner(author_id)").eq("status", "open").order("id")),
          selectAll<{ user_id: string }>(() => db.from("member_strikes").select("user_id").order("id")),
        ]);
        const strikeCount = new Map<string, number>();
        strikes.forEach((x) => strikeCount.set(x.user_id, (strikeCount.get(x.user_id) ?? 0) + 1));
        const pf = new Map(profiles.map((x) => [x.id, x]));
        const A = new Set(admins.map((x) => x.user_id));
        const M = new Set(mods.map((x) => x.user_id));
        const S = new Map(status.map((x) => [x.user_id, x]));
        const noteCount = new Map<string, number>();
        notes.forEach((n) => noteCount.set(n.author_id, (noteCount.get(n.author_id) ?? 0) + 1));
        const repCount = new Map<string, number>();
        reported.forEach((r) => {
          const a = r.community_notes.author_id;
          repCount.set(a, (repCount.get(a) ?? 0) + 1);
        });
        const q = String(p.q ?? "").trim().toLowerCase();
        const members = users
          .map((u) => {
            const suspended = isBanned(u);
            return {
              id: u.id,
              email: u.email ?? "",
              first_name: pf.get(u.id)?.first_name ?? "",
              region: pf.get(u.id)?.region ?? "",
              joined: u.created_at,
              last_sign_in: u.last_sign_in_at ?? null,
              role: (A.has(u.id) ? "admin" : M.has(u.id) ? "moderator" : "member") as Role,
              suspended,
              suspend_reason: suspended ? S.get(u.id)?.reason ?? "" : "",
              notes_sent: noteCount.get(u.id) ?? 0,
              open_reports: repCount.get(u.id) ?? 0,
              strikes: strikeCount.get(u.id) ?? 0,
            };
          })
          .filter((m) => !q || m.email.toLowerCase().includes(q) || m.first_name.toLowerCase().includes(q))
          .sort((a, b) => b.open_reports - a.open_reports || b.joined.localeCompare(a.joined));
        return json({ members });
      }

      case "suspend": {
        needAdmin();
        const target = uuidParam(p.user_id, "Choose a member.");
        if (target === uid) throw new HttpError(400, "You can't suspend your own account.");
        if ((await roleOf(target)) === "admin") throw new HttpError(400, "Remove their admin role first.");
        const user = await userOf(target);
        if (!user) throw new HttpError(404, "That member no longer exists.");
        // A second suspension while one is running would record a second violation for the same episode
        // (a double tap, or suspending again from a second report).
        if (isBanned(user)) throw new HttpError(409, "This member is already suspended.");
        const reason = String(p.reason ?? "").slice(0, 300);

        // The strike keeps a copy of the message that broke the standards, to show them on return. It must be
        // their own note: anything else would show them another member's words.
        const noteId = p.note_id ? uuidParam(p.note_id, "That note wasn't found.") : null;
        let noteBody = "";
        if (noteId) {
          const { data: n } = await must(db.from("community_notes").select("author_id, body").eq("id", noteId).maybeSingle());
          if (!n) throw new HttpError(404, "That note wasn't found.");
          if (n.author_id !== target) throw new HttpError(400, "That note was written by someone else.");
          noteBody = n.body;
        }
        const { data: strike, error: strikeErr } = await db.from("member_strikes")
          .insert({ user_id: target, note_id: noteId, note_body: noteBody, reason, created_by: uid }).select("id").single();
        if (strikeErr) {
          if (strikeErr.code === "23505") throw new HttpError(409, "This note has already been counted as a violation.");
          throw strikeErr;
        }
        const { error: banErr } = await db.auth.admin.updateUserById(target, { ban_duration: SUSPENSION });
        if (banErr) {
          await db.from("member_strikes").delete().eq("id", strike.id);
          throw banErr;
        }
        const { count } = await must(db.from("member_strikes").select("id", { count: "exact", head: true }).eq("user_id", target));
        const strikes = count ?? 1;
        await must(db.from("member_status").upsert({ user_id: target, suspended: true, reason, updated_by: uid, updated_at: new Date().toISOString() }));
        // A suspended member's Pass it on notes stop reaching anyone.
        let hidden = 0;
        if (p.hide_notes !== false) {
          const { data } = await must(db.from("community_notes").update({ status: "hidden", review_note: "Author suspended", reviewed_by: uid, reviewed_at: new Date().toISOString() }).eq("author_id", target).neq("status", "hidden").select("id"));
          hidden = data?.length ?? 0;
        }
        await audit("suspend", { user: target, email: user.email ?? "", note: noteId ?? undefined, detail: { reason, notes_hidden: hidden, strikes } });
        return json({ ok: true, notes_hidden: hidden, strikes });
      }

      case "restore": {
        needAdmin();
        const target = uuidParam(p.user_id, "Choose a member.");
        if (target === uid) throw new HttpError(400, "You can't restore your own account.");
        const user = await userOf(target);
        if (!user) throw new HttpError(404, "That member no longer exists.");
        const reason = String(p.reason ?? "").slice(0, 300);
        const { error } = await db.auth.admin.updateUserById(target, { ban_duration: "none" });
        if (error) throw error;
        await must(db.from("member_status").upsert({ user_id: target, suspended: false, reason: "", updated_by: uid, updated_at: new Date().toISOString() }));
        await audit("restore", { user: target, email: user.email ?? "", detail: { reason } });
        return json({ ok: true, notes_hidden: 0, strikes: 0 });
      }

      case "delete_member": {
        needAdmin();
        const target = uuidParam(p.user_id, "Choose a member.");
        if (target === uid) throw new HttpError(400, "You can't delete your own account here.");
        if ((await roleOf(target)) === "admin") throw new HttpError(400, "Remove their admin role first.");
        const user = await userOf(target);
        if (!user) throw new HttpError(404, "That member no longer exists.");
        // Voice notes first: if they can't be removed, stop, so no one's family recordings outlive the account.
        for (let i = 0; i < 50; i++) {
          const { data: files, error } = await db.storage.from("postcard-audio").list(target, { limit: 100 });
          if (error) throw error;
          if (!files?.length) break;
          const { error: re } = await db.storage.from("postcard-audio").remove(files.map((f) => `${target}/${f.name}`));
          if (re) throw re;
        }
        const { error } = await db.auth.admin.deleteUser(target);
        if (error) throw error;
        await audit("delete_member", { user: target, email: user.email ?? "", detail: { reason: String(p.reason ?? "").slice(0, 300) } });
        return json({ ok: true });
      }

      case "set_role": {
        needAdmin();
        const target = uuidParam(p.user_id, "Choose a member.");
        const to = String(p.role ?? "") as Role;
        if (!["admin", "moderator", "member"].includes(to)) throw new HttpError(400, "Unknown role.");
        if (target === uid) {
          if (to !== "admin") throw new HttpError(400, "You can't remove your own admin role.");
          return json({ ok: true }); // already an admin
        }
        const user = await userOf(target);
        if (!user) throw new HttpError(404, "That member no longer exists.");
        const from = await roleOf(target);
        if (from !== to) {
          if (to === "admin") await must(db.from("admins").upsert({ user_id: target }));
          if (to === "moderator") await must(db.from("moderators").upsert({ user_id: target }));
          if (to !== "admin") await must(db.from("admins").delete().eq("user_id", target));
          if (to !== "moderator") await must(db.from("moderators").delete().eq("user_id", target));
          // Two admins demoting each other at the same moment could leave nobody; put this one back if so.
          const { count } = await must(db.from("admins").select("user_id", { count: "exact", head: true }));
          if (!count) {
            await db.from("admins").insert({ user_id: target });
            throw new HttpError(409, "There has to be at least one admin.");
          }
        }
        await audit("set_role", { user: target, email: user.email ?? "", detail: { role: to, from } });
        return json({ ok: true });
      }

      case "notes": {
        const st = ["pending", "approved", "hidden"].includes(p.status) ? p.status : "pending";
        const { data } = await must(db
          .from("community_notes")
          .select("id, author_id, body, signer, region, days_sober, status, screen_flags, review_note, created_at, reviewed_at")
          .eq("status", st)
          .order("created_at", { ascending: st === "pending" })
          .limit(200));
        const rows = data ?? [];
        const emails = isAdmin ? await emailsOf(rows.map((r) => r.author_id)) : new Map<string, string>();
        return json({
          notes: rows.map((r) => ({ ...r, author_id: isAdmin ? r.author_id : null, author_email: isAdmin ? emails.get(r.author_id) ?? "" : "", own: r.author_id === uid })),
        });
      }

      case "moderate_note": {
        const id = uuidParam(p.id, "Note not found.");
        const to = String(p.status ?? "");
        if (!["approved", "hidden"].includes(to)) throw new HttpError(400, "Approve or hide.");
        const { data: n } = await must(db.from("community_notes").select("author_id").eq("id", id).maybeSingle());
        if (!n) throw new HttpError(404, "Note not found.");
        if (n.author_id === uid) throw new HttpError(400, "Someone else has to review your own note.");
        await must(db.from("community_notes").update({ status: to, reviewed_by: uid, reviewed_at: new Date().toISOString(), review_note: String(p.note ?? "").slice(0, 200) }).eq("id", id));
        await audit(to === "approved" ? "approve_note" : "hide_note", { note: id, detail: { note: String(p.note ?? "").slice(0, 200) } });
        return json({ ok: true });
      }

      case "reports": {
        const st = ["open", "dismissed", "actioned"].includes(p.status) ? p.status : "open";
        const { data } = await must(db
          .from("community_note_reports")
          .select("id, note_id, reason, status, created_at, community_notes!inner(id, author_id, body, signer, region, days_sober, status, created_at)")
          .eq("status", st)
          .order("created_at", { ascending: false })
          .limit(500));
        type Row = { note_id: string; reason: string; created_at: string; community_notes: { author_id: string; body: string; signer: string; region: string; days_sober: number; status: string; created_at: string } };
        const groups = new Map<string, { note_id: string; body: string; signer: string; region: string; days_sober: number; note_status: string; author_id: string; reasons: Record<string, number>; count: number; last: string }>();
        ((data ?? []) as unknown as Row[]).forEach((r) => {
          const g = groups.get(r.note_id) ?? { note_id: r.note_id, body: r.community_notes.body, signer: r.community_notes.signer, region: r.community_notes.region, days_sober: r.community_notes.days_sober, note_status: r.community_notes.status, author_id: r.community_notes.author_id, reasons: {}, count: 0, last: r.created_at };
          g.reasons[r.reason] = (g.reasons[r.reason] ?? 0) + 1;
          g.count++;
          if (r.created_at > g.last) g.last = r.created_at;
          groups.set(r.note_id, g);
        });
        const list = [...groups.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
        const emails = isAdmin ? await emailsOf(list.map((g) => g.author_id)) : new Map<string, string>();
        // The strikes table is small; reading it whole avoids a URL with hundreds of ids in it.
        const sk = isAdmin && list.length ? await selectAll<{ user_id: string }>(() => db.from("member_strikes").select("user_id").order("id")) : [];
        const strikesOf = (id: string) => sk.filter((x) => x.user_id === id).length;
        return json({ reports: list.map((g) => ({ ...g, author_id: isAdmin ? g.author_id : null, author_email: isAdmin ? emails.get(g.author_id) ?? "" : "", author_strikes: isAdmin ? strikesOf(g.author_id) : 0 })) });
      }

      case "resolve_reports": {
        const noteId = uuidParam(p.note_id, "Note not found.");
        const to = p.resolution === "actioned" ? "actioned" : "dismissed";
        const { data: n } = await must(db.from("community_notes").select("author_id, status").eq("id", noteId).maybeSingle());
        if (!n) throw new HttpError(404, "Note not found.");
        let restored = false;
        if (p.hide_note) {
          await must(db.from("community_notes").update({ status: "hidden", review_note: "Hidden after review of reports", reviewed_by: uid, reviewed_at: new Date().toISOString() }).eq("id", noteId));
        } else if (p.restore_note) {
          // Keeping a note puts it back in front of newcomers: the same rule as approving it.
          if (n.author_id === uid) throw new HttpError(400, "Someone else has to review your own note.");
          // Only a note that was live and then hidden goes back. A note still waiting for review stays in the queue.
          if (n.status === "hidden") {
            await must(db.from("community_notes").update({ status: "approved", review_note: "Reports reviewed: kept", reviewed_by: uid, reviewed_at: new Date().toISOString() }).eq("id", noteId));
            restored = true;
          }
        }
        await must(db.from("community_note_reports").update({ status: to, resolved_by: uid, resolved_at: new Date().toISOString() }).eq("note_id", noteId).eq("status", "open"));
        await audit(`reports_${to}`, { note: noteId, detail: { hide_note: !!p.hide_note, restore_note: restored } });
        return json({ ok: true });
      }

      case "pending": {
        // A light check for the "waiting for you" notice in the app.
        const [n, r] = await Promise.all([
          must(db.from("community_notes").select("id", { count: "exact", head: true }).eq("status", "pending")),
          selectAll<{ note_id: string }>(() => db.from("community_note_reports").select("note_id").eq("status", "open").order("id")),
        ]);
        return json({ notes_pending: n.count ?? 0, reports_open: new Set(r.map((x) => x.note_id)).size });
      }

      case "settings": {
        const { data } = await must(db.from("app_settings").select("key, value"));
        const v = Object.fromEntries((data ?? []).map((x) => [x.key, x.value]));
        return json({ settings: { report_hide_threshold: Number(v.report_hide_threshold ?? 1) } });
      }

      case "set_setting": {
        needAdmin();
        if (p.key !== "report_hide_threshold") throw new HttpError(400, "Unknown setting.");
        const n = Math.round(Number(p.value));
        if (!Number.isFinite(n) || n < 1 || n > 20) throw new HttpError(400, "Choose a number from 1 to 20.");
        await must(db.from("app_settings").upsert({ key: p.key, value: n, updated_by: uid, updated_at: new Date().toISOString() }));
        await audit("set_setting", { detail: { key: p.key, value: n } });
        return json({ ok: true });
      }

      // ---------------- Treatment centers (admins only) ----------------
      case "orgs": {
        needAdmin();
        const [orgs, programs, codes, staff, members] = await Promise.all([
          selectAll<{ id: string; name: string; short_name: string; color_primary: string; color_accent: string; logo_path: string | null; active: boolean; created_at: string }>(() => db.from("orgs").select("*").order("created_at")),
          selectAll<{ id: string; org_id: string; name: string }>(() => db.from("org_programs").select("id, org_id, name").order("created_at")),
          selectAll<{ code: string; org_id: string; program_id: string; active: boolean }>(() => db.from("org_codes").select("code, org_id, program_id, active").order("created_at")),
          selectAll<{ org_id: string; user_id: string; role: string }>(() => db.from("org_staff").select("org_id, user_id, role").order("created_at")),
          selectAll<{ org_id: string }>(() => db.from("org_members").select("org_id").is("left_at", null).order("id")),
        ]);
        const emails = await emailsOf(staff.map((x) => x.user_id));
        return json({
          orgs: orgs.map((o) => ({
            ...o,
            members: members.filter((m) => m.org_id === o.id).length,
            programs: programs.filter((p) => p.org_id === o.id).map((p) => ({ ...p, codes: codes.filter((c) => c.program_id === p.id) })),
            staff: staff.filter((x) => x.org_id === o.id).map((x) => ({ ...x, email: emails.get(x.user_id) ?? "" })),
          })),
        });
      }

      case "org_save": {
        needAdmin();
        const hex = (v: unknown, d: string) => (/^#[0-9a-fA-F]{6}$/.test(String(v ?? "")) ? String(v) : d);
        const row = {
          name: String(p.name ?? "").trim().slice(0, 80),
          short_name: String(p.short_name ?? "").trim().slice(0, 30),
          color_primary: hex(p.color_primary, "#3438a8"),
          color_accent: hex(p.color_accent, "#ff6a4d"),
          active: p.active !== false,
        };
        if (row.name.length < 2) throw new HttpError(400, "Add the center's name.");
        let id = p.id ? uuidParam(p.id, "Center not found.") : null;
        if (id) await must(db.from("orgs").update(row).eq("id", id));
        else id = (await must(db.from("orgs").insert(row).select("id").single())).data!.id as string;
        await audit(p.id ? "org_update" : "org_create", { detail: { org: id, name: row.name } });
        return json({ ok: true, id });
      }

      case "org_logo": {
        needAdmin();
        const id = uuidParam(p.org_id, "Center not found.");
        const mime = String(p.mime ?? "");
        const ext = ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as Record<string, string>)[mime];
        if (!ext) throw new HttpError(400, "Use a PNG, JPEG or WebP image.");
        const b64 = String(p.data ?? "").replace(/^data:[^,]+,/, "");
        const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
        if (!bytes.length || bytes.length > 1024 * 1024) throw new HttpError(400, "The logo must be under 1 MB.");
        const path = `${id}/${Date.now()}.${ext}`;
        const { error } = await db.storage.from("org-logos").upload(path, bytes, { contentType: mime, upsert: false });
        if (error) throw error;
        const { data: before } = await must(db.from("orgs").select("logo_path").eq("id", id).maybeSingle());
        await must(db.from("orgs").update({ logo_path: path }).eq("id", id));
        // The old logo file goes too, so replaced logos don't pile up.
        if (before?.logo_path && before.logo_path !== path) await db.storage.from("org-logos").remove([before.logo_path]);
        await audit("org_logo", { detail: { org: id, path } });
        return json({ ok: true, logo_path: path });
      }

      case "org_delete": {
        // Removes a center: its logo files, programs, codes, staff links, enrollments and every shared summary.
        // Members' own Year One accounts and data are untouched.
        needAdmin();
        const id = uuidParam(p.org_id, "Center not found.");
        const { data: files } = await db.storage.from("org-logos").list(id, { limit: 100 });
        if (files?.length) {
          const { error } = await db.storage.from("org-logos").remove(files.map((f) => `${id}/${f.name}`));
          if (error) throw error;
        }
        const { data: o } = await must(db.from("orgs").select("name").eq("id", id).maybeSingle());
        await must(db.from("orgs").delete().eq("id", id));
        await audit("org_delete", { detail: { org: id, name: o?.name ?? "" } });
        return json({ ok: true });
      }

      case "program_add": {
        needAdmin();
        const org = uuidParam(p.org_id, "Center not found.");
        const name = String(p.name ?? "").trim().slice(0, 60);
        if (name.length < 2) throw new HttpError(400, "Name the program, for example Residential or Intensive outpatient.");
        const { data } = await must(db.from("org_programs").insert({ org_id: org, name }).select("id").single());
        await audit("program_add", { detail: { org, name } });
        return json({ ok: true, id: data!.id });
      }

      case "code_create": {
        needAdmin();
        const org = uuidParam(p.org_id, "Center not found.");
        const program = uuidParam(p.program_id, "Program not found.");
        const { data: prog } = await must(db.from("org_programs").select("org_id").eq("id", program).maybeSingle());
        if (!prog || prog.org_id !== org) throw new HttpError(400, "That program belongs to another center.");
        const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I, so codes read cleanly
        for (let attempt = 0; attempt < 5; attempt++) {
          const bytes = crypto.getRandomValues(new Uint8Array(8));
          const code = Array.from(bytes, (b) => ABC[b % ABC.length]).join("");
          const { error } = await db.from("org_codes").insert({ code, org_id: org, program_id: program });
          if (!error) { await audit("code_create", { detail: { org, program, code } }); return json({ ok: true, code }); }
          if (error.code !== "23505") throw error;
        }
        throw new HttpError(500, "Couldn't make a unique code. Try again.");
      }

      case "code_set": {
        needAdmin();
        const code = String(p.code ?? "").toUpperCase();
        if (!/^[A-Z0-9]{6,12}$/.test(code)) throw new HttpError(400, "Code not found.");
        await must(db.from("org_codes").update({ active: p.active === true }).eq("code", code));
        await audit("code_set", { detail: { code, active: p.active === true } });
        return json({ ok: true });
      }

      case "staff_add": {
        needAdmin();
        const org = uuidParam(p.org_id, "Center not found.");
        const email = String(p.email ?? "").trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, "Enter their work email.");
        const role = p.role === "manager" ? "manager" : "viewer";
        let user = (await allUsers()).find((u) => (u.email ?? "").toLowerCase() === email);
        let temp: string | null = null;
        if (!user) {
          const ABC = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
          temp = Array.from(crypto.getRandomValues(new Uint8Array(14)), (b) => ABC[b % ABC.length]).join("");
          const { data, error } = await db.auth.admin.createUser({ email, password: temp, email_confirm: true, user_metadata: { partner_staff: true } });
          if (error) throw error;
          user = { id: data.user.id, email, created_at: data.user.created_at };
        }
        await must(db.from("org_staff").upsert({ org_id: org, user_id: user.id, role }));
        await audit("staff_add", { user: user.id, email, detail: { org, role } });
        return json({ ok: true, temp_password: temp });
      }

      case "staff_remove": {
        needAdmin();
        const org = uuidParam(p.org_id, "Center not found.");
        const target = uuidParam(p.user_id, "Staff member not found.");
        await must(db.from("org_staff").delete().eq("org_id", org).eq("user_id", target));
        await audit("staff_remove", { user: target, detail: { org } });
        return json({ ok: true });
      }

      case "audit": {
        needAdmin();
        const { data } = await must(db.from("admin_audit").select("*").order("created_at", { ascending: false }).limit(300));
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
