// The trip's short link for texts (owner, 14 Dec 2026: "Use the app to
// message everyone, not reply here, with a huge link"): SITE/t/<code>
// instead of SITE/trip/<20-character id>. The code is made once per trip
// and kept at tripSecrets/{trip}/shortCode; links/<code> holds the trip id
// for the app to open (anyone may read one; only the service account writes).

import { randomInt } from "node:crypto";
import { SITE } from "./blast.mjs";

/** No 0/o, 1/l/i: a code read aloud or retyped stays right. */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const LENGTH = 5;

/**
 * A new random code.
 * Inputs: pick — a random index under n (node's randomInt; tests give their own).
 * Output: 5 characters from ALPHABET.
 * Example (links.test.mjs): newCode(() => 0) → "aaaaa"
 */
export function newCode(pick = randomInt) {
  return Array.from({ length: LENGTH }, () => ALPHABET[pick(ALPHABET.length)]).join("");
}

/**
 * The trip's short link, made on first use. Without the service account,
 * or when a read or write fails, it gives the long link, which always works.
 * Inputs: admin — server.mjs's client, or null; tripId; pick (for tests).
 * Output: "travel-ca8f9.web.app/t/<code>" or "travel-ca8f9.web.app/trip/<id>".
 * Examples (links.test.mjs):
 *   no code yet       → makes one, writes links/<code> = trip and tripSecrets/<trip>/shortCode
 *   a kept code       → the same link again, nothing written
 *   admin null        → the long link
 */
export async function shortLink(admin, tripId, pick = randomInt) {
  const long = `${SITE}/trip/${tripId}`;
  if (!admin) return long;
  const kept = await admin.get(`tripSecrets/${tripId}/shortCode`);
  if (!kept.ok) return long;
  if (typeof kept.value === "string") return `${SITE}/t/${kept.value}`;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode(pick);
    const taken = await admin.get(`links/${code}`);
    if (!taken.ok) return long;
    if (taken.value !== null) continue;
    const linked = await admin.put(`links/${code}`, tripId);
    const keptNow = linked.ok && (await admin.put(`tripSecrets/${tripId}/shortCode`, code));
    return keptNow?.ok ? `${SITE}/t/${code}` : long;
  }
  return long;
}
