// Replies by text: a friend answers a trip text on their phone, and the
// answer lands in that trip's Feed as their post and goes by text to the
// rest of the crew with a number, never back to them. AWS End User
// Messaging hands each incoming text to an SNS topic, which calls this
// Lambda (handler.mjs). Replies have no daily cap (owner, 14 Dec 2026);
// the only guard is against loops: a reply the same as that phone's last,
// or within 1 s of it, is dropped.

import { markIntroduced, smsText } from "./blast.mjs";

/** The longest Feed post (web/src/features/activity/lib/lines.ts, MAX_TEXT). */
export const MAX_POST = 1000;
/** Two replies from one phone closer than this are one loop, not two messages. */
export const MIN_GAP_MS = 1000;
/** Words AWS keeps for itself (opt-out, opt-in, help): never posted or echoed. */
const KEYWORDS = /^(stop|stopall|unsubscribe|cancel|end|quit|optout|opt-out|revoke|help|info|start|unstop|yes)$/i;

/**
 * Reads one SNS record from AWS End User Messaging's two-way SMS.
 * Inputs: record — an SNS event record; its Sns.Message is JSON with
 *   originationNumber (the friend), destinationNumber (our number), messageBody.
 * Output: { from, body } or null when it is not a usable text.
 * Examples (replies.test.mjs):
 *   Message '{"originationNumber":"+14155550101","messageBody":" Hi "}' → { from: "+14155550101", body: "Hi" }
 *   Message "not json"                                                  → null
 */
export function readInbound(record) {
  let message;
  try {
    message = JSON.parse(record?.Sns?.Message ?? "");
  } catch {
    return null;
  }
  const from = typeof message?.originationNumber === "string" ? message.originationNumber : "";
  const body = typeof message?.messageBody === "string" ? message.messageBody.trim() : "";
  return /^\+[1-9]\d{7,14}$/.test(from) && body ? { from, body } : null;
}

/**
 * Posts one reply to the Feed of every trip where its number belongs to a
 * member, and texts it to that trip's other numbers. A send is paid, so
 * nothing retries. It logs counts and reason codes only.
 *
 * Inputs: inbound — { from, body } from readInbound; deps — db (the admin
 *   client of server.mjs), send (e164, text → a send result, as handler.mjs),
 *   onlyTo (test mode: only these numbers get an echo), now, log.
 * Output: one { tripId, result } per matching trip; result is "posted",
 *   "duplicate", "too_soon", "keyword" or "db_failed"; [] for an unknown number.
 * Examples (replies.test.mjs):
 *   RB's number, "On my way"  → a post by rb in t1; texts to LC and KA ("RB: On my way", the first with the intro), none to RB
 *   the same words again      → "duplicate"; nothing posted or sent
 *   "STOP"                    → []; nothing read, posted or sent
 */
export async function handleReply({ from, body }, { db, send, onlyTo = [], now = Date.now, log = () => {} }) {
  if (KEYWORDS.test(body)) {
    log({ reply: "keyword" });
    return [];
  }
  const secrets = await db.get("tripSecrets");
  if (!secrets.ok) {
    log({ reply: "db_failed" });
    return [];
  }
  const outcomes = [];
  for (const [tripId, trip] of Object.entries(secrets.value ?? {})) {
    const memberId = Object.keys(trip?.phones ?? {}).find((id) => trip.phones[id]?.e164 === from);
    if (memberId) outcomes.push({ tripId, result: await replyInTrip(tripId, memberId, trip, from, body, { db, send, onlyTo, now }) });
  }
  log({ reply: outcomes.length === 0 ? "unknown_number" : outcomes.map((o) => o.result) });
  return outcomes;
}

/** One trip's part of handleReply: the loop guard, the post, then the echo. */
async function replyInTrip(tripId, memberId, trip, from, body, { db, send, onlyTo, now }) {
  const last = trip.replyGuard?.[memberId];
  if (last?.text === body) return "duplicate";
  if (typeof last?.at === "number" && now() - last.at < MIN_GAP_MS) return "too_soon";
  const guarded = await db.put(`tripSecrets/${tripId}/replyGuard/${memberId}`, { text: body, at: now() });
  if (!guarded.ok) return "db_failed";

  const text = body.slice(0, MAX_POST);
  const posted = await db.post(`trips/${tripId}/activity`, { kind: "post", by: memberId, at: now(), text });
  if (!posted.ok) return "db_failed";

  const [name, member] = await Promise.all([db.get(`trips/${tripId}/info/name`), db.get(`trips/${tripId}/crew/members/${memberId}/name`)]);
  const tripName = typeof name.value === "string" ? name.value : "Our";
  const signed = typeof member.value === "string" ? member.value : undefined;
  const introduced = trip.introduced ?? {};
  const fresh = [];
  for (const [id, phone] of Object.entries(trip.phones ?? {})) {
    const e164 = phone?.e164;
    if (id === memberId || e164 === from || typeof e164 !== "string") continue;
    if (onlyTo.length > 0 && !onlyTo.includes(e164)) continue;
    const sent = await send(e164, smsText(tripName, text, tripId, signed, introduced[id] !== true));
    if (sent?.status === "sent" && introduced[id] !== true) fresh.push(id);
  }
  await markIntroduced(db, tripId, fresh);
  return "posted";
}
