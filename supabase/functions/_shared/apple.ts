// Verifying Apple's signed App Store data (StoreKit 2 transactions and App Store Server Notifications V2).
// Each is a JWS whose header carries the signing certificate chain (x5c): Apple's leaf, Apple's intermediate, and
// Apple Root CA - G3. We check the root is exactly Apple's (by SHA-256 fingerprint), that each certificate was signed
// by the next and was valid when the data was signed, that the leaf and intermediate carry Apple's marker
// extensions, and finally the JWS signature itself with the leaf's key.
import * as x509 from "npm:@peculiar/x509@1.12.3";
import { compactVerify, decodeProtectedHeader } from "npm:jose@5.9.6";

x509.cryptoProvider.set(crypto);

/** SHA-256 fingerprint of Apple Root CA - G3 (https://www.apple.com/certificateauthority/). */
export const APPLE_ROOT_G3_SHA256 = "63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179";
const LEAF_OID = "1.2.840.113635.100.6.11.1";
const INTERMEDIATE_OID = "1.2.840.113635.100.6.2.1";

const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const payloadOf = (jws: string) => JSON.parse(new TextDecoder().decode(b64(jws.split(".")[1].replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(jws.split(".")[1].length / 4) * 4, "="))));

/** Verify a JWS from Apple and return its payload, or throw. `rootFingerprint` is for tests only. */
export async function verifyAppleJws<T = Record<string, unknown>>(jws: string, rootFingerprint = APPLE_ROOT_G3_SHA256): Promise<T> {
  if (typeof jws !== "string" || jws.split(".").length !== 3) throw new Error("not a JWS");
  const header = decodeProtectedHeader(jws);
  if (header.alg !== "ES256" || !Array.isArray(header.x5c) || header.x5c.length !== 3) throw new Error("unexpected header");
  const [leaf, intermediate, root] = header.x5c.map((c) => new x509.X509Certificate(b64(c)));
  if (hex(await crypto.subtle.digest("SHA-256", root.rawData)) !== rootFingerprint) throw new Error("root is not Apple Root CA - G3");
  const unverified = payloadOf(jws) as { signedDate?: number };
  const at = new Date(typeof unverified.signedDate === "number" ? unverified.signedDate : Date.now());
  const inWindow = (c: x509.X509Certificate) => c.notBefore <= at && at <= c.notAfter;
  if (![leaf, intermediate, root].every(inWindow)) throw new Error("certificate not valid when signed");
  if (!(await root.verify({ publicKey: root.publicKey, signatureOnly: true }))) throw new Error("root signature");
  if (!(await intermediate.verify({ publicKey: root.publicKey, signatureOnly: true }))) throw new Error("intermediate not signed by root");
  if (!(await leaf.verify({ publicKey: intermediate.publicKey, signatureOnly: true }))) throw new Error("leaf not signed by intermediate");
  if (!leaf.getExtension(LEAF_OID) || !intermediate.getExtension(INTERMEDIATE_OID)) throw new Error("missing Apple extensions");
  const key = await leaf.publicKey.export({ name: "ECDSA", namedCurve: "P-256" } as EcKeyImportParams, ["verify"]);
  const { payload } = await compactVerify(jws, key);
  return JSON.parse(new TextDecoder().decode(payload)) as T;
}

export type AppleTransaction = {
  bundleId: string; productId: string; originalTransactionId: string; transactionId: string;
  expiresDate?: number; revocationDate?: number; appAccountToken?: string; environment?: string; type?: string;
};

export const BUNDLE_ID = "com.yearone.recovery";
export const PLUS_PRODUCTS = ["com.yearone.recovery.plus.monthly", "com.yearone.recovery.plus.yearly"];

/**
 * Apple can send notifications (and the app can send transactions) out of order. The end date only moves forward,
 * except when Apple says the purchase was refunded or revoked. A revoked subscription comes back only with a later
 * period (a new purchase or renewal) or Apple reversing the refund.
 */
export function mergeEntitlement(
  old: { expires_at: string | null; revoked: boolean } | null,
  next: { expires_at: string | null; revoked: boolean },
  refundReversed = false,
): { expires_at: string | null; revoked: boolean } {
  if (!old || next.revoked) return next;
  const o = old.expires_at ? Date.parse(old.expires_at) : 0;
  const n = next.expires_at ? Date.parse(next.expires_at) : 0;
  const later = n > o;
  if (old.revoked && !later && !refundReversed) return old;
  return { expires_at: later ? next.expires_at : old.expires_at, revoked: false };
}
