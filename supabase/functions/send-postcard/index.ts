// send-postcard: lets one of a person's contributors send a written or voice postcard
// through a private invite link, without an account.
//
//   GET  ?token=...  -> { recipient, from } for the recorder page greeting
//   POST multipart/form-data
//        token     invite token (48 hex chars)
//        kind      "text" | "audio"
//        body      text message, or an optional written version of a voice note
//        audio     audio file (kind=audio), at most 10 MB
//        duration  seconds (kind=audio), 1-120
//        special   "true" to save it for a big moment (rare tier, postcards only)
//        purpose   "postcard" (default) | "milestone" | "hard_moment"
//        open_at   for milestone letters: 30 | 60 | 90 | 180 | 270 | 365 (days)
//
// Only a SHA-256 hash of each token is stored. Audio goes to the private
// postcard-audio bucket, readable only by the recipient.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const AUDIO_EXT: Record<string, string> = {
  "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3",
  "audio/wav": "wav", "audio/x-wav": "wav", "audio/aac": "aac", "audio/x-m4a": "m4a",
};
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_SECONDS = 120;
const MAX_TEXT = 1000;
const MAX_LETTER = 4000;
const PURPOSES = ["postcard", "milestone", "hard_moment"];
const MILESTONES = [30, 60, 90, 180, 270, 365];
const DAILY_LIMIT = 10;
const LINK_GONE = "This link has expired or been turned off. Ask for a new one.";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

// ------------------------------------------------------------------ arrival notification
// When someone's people send something: one notification a day at most, following their settings (notifications
// on, the "Postcards and messages" switch, quiet hours in their time zone, discreet text by default), and none on a
// day they reported a return to use. A postcard isn't shown yet: it arrives on a day they keep, so the notification
// says that instead of opening it.
const EXPO_URL = "https://exp.host/--/api/v2/push/send";
function localNow(tz: string): { day: string; min: number } {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { day: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
  } catch {
    return localNow("America/Los_Angeles");
  }
}
const hm = (t: string) => { const [h, m] = (t || "0:0").split(":").map(Number); return h * 60 + m; };
const inQuiet = (min: number, a0: string, b0: string) => { const a = hm(a0), b = hm(b0); if (a === b) return false; return a < b ? min >= a && min < b : min >= a || min < b; };

async function notifyArrival(ownerId: string, from: string, purpose: string) {
  const { data: pr } = await db.from("notification_prefs").select("enabled, discreet, timezone, quiet_start, quiet_end, kinds").eq("owner_id", ownerId).maybeSingle();
  if (pr && (!pr.enabled || pr.kinds?.arrivals === false)) return;
  const tz = pr?.timezone || "America/Los_Angeles";
  const now = localNow(tz);
  if (inQuiet(now.min, pr?.quiet_start || "22:00", pr?.quiet_end || "07:00")) return;
  const { data: ci } = await db.from("checkins").select("sober").eq("owner_id", ownerId).eq("day", now.day).maybeSingle();
  if (ci && ci.sober === false) return;
  const { data: tokens } = await db.from("push_tokens").select("token").eq("owner_id", ownerId);
  if (!tokens?.length) return;
  const { error } = await db.from("notification_log").insert({ owner_id: ownerId, kind: "arrivals", local_day: now.day });
  if (error) return; // already told them today
  const discreet = pr?.discreet !== false;
  const body = discreet ? "Something new is waiting for you."
    : purpose === "milestone" ? `${from} sealed a letter for one of your milestones.`
    : purpose === "hard_moment" ? `${from} left you a message for hard moments. It's in Support whenever you need it.`
    : `${from} sent you a postcard. It arrives on a day you keep.`;
  const res = await fetch(EXPO_URL, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(tokens.map((t) => ({ to: t.token, title: "Year One", body: body.slice(0, 178), sound: "default", data: { go: "today" } }))) });
  const out = await res.json().catch(() => ({}));
  const gone = tokens.filter((_, j) => out?.data?.[j]?.details?.error === "DeviceNotRegistered").map((t) => t.token);
  if (gone.length) await db.from("push_tokens").delete().in("token", gone);
}

async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

type Invite = {
  owner_id: string;
  contributor_id: string;
  contributors: { display_name: string; can_send: boolean } | null;
};

async function findInvite(token: string | null): Promise<Invite | null> {
  if (!token || !/^[a-f0-9]{48}$/.test(token)) return null;
  const { data, error } = await db
    .from("contributor_invites")
    .select("owner_id, contributor_id, expires_at, revoked_at, contributors(display_name, can_send)")
    .eq("token_hash", await sha256(token))
    .maybeSingle();
  if (error) throw error;
  if (!data || data.revoked_at || new Date(data.expires_at) < new Date()) return null;
  const c = data.contributors as unknown as Invite["contributors"];
  if (!c?.can_send) return null;
  return { owner_id: data.owner_id, contributor_id: data.contributor_id, contributors: c };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let uploaded: string | null = null;
  try {
    if (req.method === "GET") {
      const invite = await findInvite(new URL(req.url).searchParams.get("token"));
      if (!invite) return json({ error: LINK_GONE }, 404);
      const { data: p } = await db.from("profiles").select("first_name").eq("id", invite.owner_id).maybeSingle();
      return json({ recipient: p?.first_name || "your person", from: invite.contributors!.display_name });
    }
    if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

    const form = await req.formData();
    const invite = await findInvite(String(form.get("token") ?? ""));
    if (!invite) return json({ error: LINK_GONE }, 404);

    const since = new Date(Date.now() - 864e5).toISOString();
    const { count, error: countErr } = await db
      .from("postcards")
      .select("id", { count: "exact", head: true })
      .eq("contributor_id", invite.contributor_id)
      .gte("created_at", since);
    if (countErr) throw countErr;
    if ((count ?? 0) >= DAILY_LIMIT) {
      return json({ error: "That's plenty for today. Thank you! You can send more tomorrow." }, 429);
    }

    const kind = String(form.get("kind") ?? "");
    const purpose = String(form.get("purpose") ?? "postcard");
    if (!PURPOSES.includes(purpose)) return json({ error: "Choose what kind of message this is." }, 400);
    const openAt = purpose === "milestone" ? Number(form.get("open_at")) : null;
    if (purpose === "milestone" && !MILESTONES.includes(openAt as number)) return json({ error: "Choose which milestone this letter is for." }, 400);
    const special = purpose === "postcard" && form.get("special") === "true";
    const body = String(form.get("body") ?? "").trim();
    const maxText = purpose === "milestone" ? MAX_LETTER : MAX_TEXT;
    if (body.length > maxText) return json({ error: `Please keep it under ${maxText} characters.` }, 400);

    const row: Record<string, unknown> = {
      owner_id: invite.owner_id,
      contributor_id: invite.contributor_id,
      source: "person",
      kind,
      purpose,
      open_at_days: openAt,
    };

    if (kind === "text") {
      if (!body) return json({ error: "Write a message first." }, 400);
      row.body = body;
      row.tier = special ? "b" : body.length >= 160 ? "m" : "s";
    } else if (kind === "audio") {
      const file = form.get("audio");
      if (!(file instanceof File)) return json({ error: "Record a message first." }, 400);
      const type = file.type.split(";")[0].trim().toLowerCase();
      const ext = AUDIO_EXT[type];
      if (!ext) return json({ error: "That audio format isn't supported." }, 415);
      if (file.size === 0 || file.size > MAX_BYTES) return json({ error: "That recording is too large. Keep it under two minutes." }, 413);
      const seconds = Math.round(Number(form.get("duration")));
      if (!(seconds >= 1 && seconds <= MAX_SECONDS)) return json({ error: "Recordings can be 1 second to 2 minutes long." }, 400);

      const id = crypto.randomUUID();
      const path = `${invite.owner_id}/${id}.${ext}`;
      const { error: upErr } = await db.storage.from("postcard-audio").upload(path, file, { contentType: type, upsert: false });
      if (upErr) throw upErr;
      uploaded = path;
      Object.assign(row, {
        id,
        audio_path: path,
        duration_seconds: seconds,
        body: body || null,
        tier: special ? "b" : seconds >= 20 ? "m" : "s",
      });
    } else {
      return json({ error: "Choose a voice or written postcard." }, 400);
    }

    const { error: insErr } = await db.from("postcards").insert(row);
    if (insErr) throw insErr;
    uploaded = null;
    await notifyArrival(invite.owner_id, invite.contributors!.display_name, purpose).catch((e) => console.error("arrival push failed", e instanceof Error ? e.message : e));
    return json({ ok: true }, 201);
  } catch (err) {
    console.error("send-postcard failed", err);
    if (uploaded) await db.storage.from("postcard-audio").remove([uploaded]).catch(() => {});
    return json({ error: "Something went wrong sending your postcard. Please try again." }, 500);
  }
});
