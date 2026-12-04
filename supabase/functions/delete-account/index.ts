// delete-account: the signed-in person deletes their account and everything in it.
//   POST { confirm: true } with the person's own session (Authorization: Bearer <access token>)
// Removes their voice notes from storage, then the auth user. Every table row cascades from the user.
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    // Verify the session with the auth server (not just the token's claims).
    const { data: u, error: ue } = await db.auth.getUser(jwt);
    if (ue || !u?.user) return json({ error: "Sign in again, then try once more." }, 401);
    const body = await req.json().catch(() => ({}));
    if (body?.confirm !== true) return json({ error: "Confirmation required." }, 400);
    const uid = u.user.id;

    // Voice notes live at <owner_id>/<postcard_id>.<ext> in the private bucket.
    for (let i = 0; i < 50; i++) {
      const { data: files, error } = await db.storage.from("postcard-audio").list(uid, { limit: 100 });
      if (error) throw error;
      if (!files?.length) break;
      const { error: re } = await db.storage.from("postcard-audio").remove(files.map((f) => `${uid}/${f.name}`));
      if (re) throw re;
    }
    const { error: de } = await db.auth.admin.deleteUser(uid);
    if (de) throw de;
    return json({ ok: true });
  } catch (e) {
    console.error("delete-account failed", e instanceof Error ? e.message : e);
    return json({ error: "Something went wrong before your account was deleted. Try again." }, 500);
  }
});
