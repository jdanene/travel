// The sender's own database access, for what no page may write: who has had
// a trip's header text, the trip's short link, and a post's "texted" mark.
// A Firebase service account (env FIREBASE_SA_JSON) signs a short JWT with
// node:crypto, Google trades it for an OAuth access token, and the Realtime
// Database's REST API takes that token. Admin access: the database rules do
// not apply, so it writes those three paths and nothing else.

import { createSign } from "node:crypto";
import { DATABASE_URL } from "./blast.mjs";

const SCOPES = "https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email";
const b64 = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

/**
 * Makes an admin database client from a service account, or null without one.
 *
 * Inputs: saJson — the service account's JSON text (client_email,
 *   private_key), or empty; fetchFn; now (ms).
 * Output: null, or { get(path), post(path, value), put(path, value) }: get
 *   gives { ok, value }, post gives { ok, name } (the new push id), put
 *   gives { ok }. Each call has 5 s and no retry; the token is kept until a
 *   minute before it ends.
 * Examples (checked by hand against the emulator's REST API shape):
 *   adminDatabase("", fetch)            → null
 *   adminDatabase(saJson, fetch).get("tripSecrets") → { ok: true, value: { t1: { phones: … } } }
 */
export function adminDatabase(saJson, fetchFn, now = Date.now) {
  let account;
  try {
    account = saJson ? JSON.parse(saJson) : null;
  } catch {
    account = null;
  }
  if (!account?.client_email || !account?.private_key) return null;
  let held = { token: "", until: 0 };

  const token = async () => {
    if (held.token && now() < held.until) return held.token;
    const issued = Math.floor(now() / 1000);
    const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: account.client_email, scope: SCOPES, aud: "https://oauth2.googleapis.com/token", iat: issued, exp: issued + 3600 })}`;
    const signature = createSign("RSA-SHA256").update(unsigned).sign(account.private_key, "base64url");
    const answer = await fetchFn("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
      signal: AbortSignal.timeout(5000),
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!answer?.access_token) return "";
    held = { token: answer.access_token, until: now() + ((answer.expires_in ?? 3600) - 60) * 1000 };
    return held.token;
  };

  const call = async (path, init = {}) => {
    const access = await token();
    if (!access) return null;
    return fetchFn(`${DATABASE_URL}/${path}.json?access_token=${encodeURIComponent(access)}`, { ...init, signal: AbortSignal.timeout(5000) }).catch(() => null);
  };
  const send = (method) => async (path, value) => {
    const response = await call(path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(value) });
    if (!response?.ok) return { ok: false };
    const body = await response.json().catch(() => null);
    return { ok: true, name: body?.name };
  };
  return {
    async get(path) {
      const response = await call(path);
      if (!response?.ok) return { ok: false };
      return { ok: true, value: await response.json().catch(() => null) };
    },
    post: send("POST"),
    put: send("PUT"),
  };
}
