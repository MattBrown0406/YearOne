// iap-notify: App Store Server Notifications V2 (set this function's URL in App Store Connect → App Information →
// App Store Server Notifications, for both Production and Sandbox). Apple posts { signedPayload }; we verify it and
// the signed transaction inside it, then update when Plus runs until (renewals, expiry, refunds, revocations).
// No sign-in: Apple's signature is the authentication. Always answers 200 for anything we can't use, so Apple
// doesn't retry forever; answers 500 only on our own failures, so Apple retries.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { type AppleTransaction, BUNDLE_ID, mergeEntitlement, PLUS_PRODUCTS, verifyAppleJws } from "../_shared/apple.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ok = (body: unknown = { ok: true }) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Notification = { notificationType: string; subtype?: string; data?: { bundleId?: string; signedTransactionInfo?: string; environment?: string } };

Deno.serve(async (req) => {
  if (req.method !== "POST") return ok({ ignored: true });
  let n: Notification;
  let t: AppleTransaction;
  try {
    const body = await req.json();
    n = await verifyAppleJws<Notification>(String(body?.signedPayload ?? ""));
    if (n.data?.bundleId !== BUNDLE_ID || !n.data?.signedTransactionInfo) return ok({ ignored: true });
    t = await verifyAppleJws<AppleTransaction>(n.data.signedTransactionInfo);
    if (!PLUS_PRODUCTS.includes(t.productId)) return ok({ ignored: true });
  } catch (e) {
    console.error("iap-notify: rejected", e instanceof Error ? e.message : e);
    return ok({ ignored: true });
  }
  try {
    const revoked = !!t.revocationDate || n.notificationType === "REFUND" || n.notificationType === "REVOKE";
    const patch = { expires_at: t.expiresDate ? new Date(t.expiresDate).toISOString() : null, revoked, product_id: t.productId, environment: t.environment ?? "", updated_at: new Date().toISOString() };
    const { data: row } = await db.from("entitlements").select("user_id, expires_at, revoked").eq("source", "apple").eq("ref", t.originalTransactionId).maybeSingle();
    if (row) {
      const when = mergeEntitlement(row, { expires_at: patch.expires_at, revoked }, n.notificationType === "REFUND_REVERSED");
      const { error } = await db.from("entitlements").update({ ...patch, ...when }).eq("source", "apple").eq("ref", t.originalTransactionId);
      if (error) throw error;
    } else if (t.appAccountToken && UUID.test(t.appAccountToken)) {
      // A purchase the app hasn't reported yet: the app set its account id as the appAccountToken.
      const { data: u } = await db.auth.admin.getUserById(t.appAccountToken);
      if (u?.user) {
        const { error } = await db.from("entitlements").insert({ source: "apple", ref: t.originalTransactionId, user_id: u.user.id, ...patch });
        if (error && !/duplicate/.test(error.message)) throw error;
      }
    }
    return ok();
  } catch (e) {
    console.error("iap-notify failed", e instanceof Error ? e.message : e);
    return new Response("retry", { status: 500 });
  }
});
