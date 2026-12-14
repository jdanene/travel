// Texts on or off for the caller's own number (owner, 14 Dec 2026: "we can
// do the normal thing like reply STOP to opt out. (but if someone wants opt
// back in do something in app)"). AWS keeps the number's opt-out list: a
// reply of STOP puts a number on it. These two calls let a member see
// whether their own saved number is on it, and take it off. They never
// touch anyone else's number.

import { database } from "./blast.mjs";

const TRIP_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Answers { action: "optStatus" | "optIn", tripId } for the caller.
 *
 * Inputs: request — { token, body }; deps — verify (verifyIdToken), fetchFn,
 *   optOut — { isOut(e164) → boolean, remove(e164) → void }, both throwing
 *   on an AWS failure (handler.mjs gives the real ones, the tests fakes).
 * Output: { status, body }: 200 { ok: true, optedOut } (after optIn,
 *   optedOut false); 400 bad_request / no_number; 401 bad_token;
 *   403 not_member; 502 db_failed / aws_failed.
 * Examples (optout.test.mjs):
 *   RB, on the list, optStatus → 200 { ok: true, optedOut: true }
 *   RB, optIn                  → RB's number off the list; 200 { ok: true, optedOut: false }
 *   a device that has not joined → 403 not_member; the list untouched
 */
export async function optCall({ token, body }, { verify, fetchFn, optOut, now = Date.now }) {
  const answer = (status, rest) => ({ status, body: status === 200 ? { ok: true, ...rest } : { ok: false, reason: rest } });
  if (!["optStatus", "optIn"].includes(body?.action) || !TRIP_ID.test(body?.tripId ?? "")) return answer(400, "bad_request");
  const who = await verify(token, { fetchFn, now: now() });
  if (!who.ok) return answer(401, "bad_token");

  const db = database(fetchFn, token);
  const device = await db.get(`trips/${body.tripId}/crew/devices/${who.uid}`);
  if (!device.ok) return answer(502, "db_failed");
  if (typeof device.value !== "string") return answer(403, "not_member");
  // The caller's own number, read with their own token: never one the request names.
  const phone = await db.get(`tripSecrets/${body.tripId}/phones/${device.value}`);
  if (!phone.ok) return answer(502, "db_failed");
  const e164 = phone.value?.e164;
  if (typeof e164 !== "string") return answer(400, "no_number");

  try {
    if (body.action === "optIn") await optOut.remove(e164);
    return answer(200, { optedOut: body.action === "optIn" ? false : await optOut.isOut(e164) });
  } catch {
    return answer(502, "aws_failed");
  }
}
