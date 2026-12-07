// iap-verify: the app sends Apple's signed transaction (StoreKit 2 JWS) after a purchase, a restore, or on launch;
// we verify it came from Apple, for this app and a Year One Plus product, and record when Plus runs until.
//   POST { transactions: string[] } with the member's session → { plus }
// Renewals, refunds and expiry also arrive through iap-notify (App Store Server Notifications), so status stays
// right even if the app isn't opened.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { type AppleTransaction, BUNDLE_ID, mergeEntitlement, PLUS_PRODUCTS, verifyAppleJws } from "../_shared/apple.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: me } = await db.auth.getUser(jwt);
    if (!me?.user) return json({ error: "Sign in again." }, 401);
    const body = await req.json().catch(() => ({}));
    const list = (Array.isArray(body?.transactions) ? body.transactions : []).filter((x: unknown) => typeof x === "string").slice(0, 10) as string[];
    let recorded = 0;
    for (const jws of list) {
      let t: AppleTransaction;
      try { t = await verifyAppleJws<AppleTransaction>(jws); } catch (e) { console.error("iap-verify: rejected", e instanceof Error ? e.message : e); continue; }
      if (t.bundleId !== BUNDLE_ID || !PLUS_PRODUCTS.includes(t.productId) || !t.originalTransactionId) continue;
      // One subscription belongs to one account: a restore on another account moves it there.
      const { data: old } = await db.from("entitlements").select("expires_at, revoked").eq("source", "apple").eq("ref", t.originalTransactionId).maybeSingle();
      const when = mergeEntitlement(old, { expires_at: t.expiresDate ? new Date(t.expiresDate).toISOString() : null, revoked: !!t.revocationDate });
      const { error } = await db.from("entitlements").upsert({
        source: "apple", ref: t.originalTransactionId, user_id: me.user.id, product_id: t.productId,
        ...when, environment: t.environment ?? "", updated_at: new Date().toISOString(),
      }, { onConflict: "source,ref" });
      if (!error) recorded++;
    }
    const { data: active } = await db.from("entitlements").select("expires_at").eq("user_id", me.user.id).eq("source", "apple")
      .eq("revoked", false).gt("expires_at", new Date().toISOString()).limit(1);
    return json({ recorded, apple: !!active?.length });
  } catch (e) {
    console.error("iap-verify failed", e instanceof Error ? e.message : e);
    return json({ error: "Something went wrong." }, 500);
  }
});
