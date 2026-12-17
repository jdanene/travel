// "Text the crew": who gets a text, and the send itself. The
// handler (handler.mjs) gives it the caller's token and the real fetch and
// SMS client; the tests give it fakes. The app's sheet keeps copies of
// smsText and recipients (web/src/features/crew/lib/texts.ts) to draw the
// preview and the count; these are the ones that decide.

import { shortLink } from "./links.mjs";

export const DATABASE_URL = "https://travel-ca8f9-default-rtdb.firebaseio.com";
export const SITE = "travel-ca8f9.web.app";
export const MAX_MESSAGE = 300;
/** The sender stops starting new texts after this long, so the Lambda (120 s) always answers. */
export const SEND_BUDGET_MS = 90_000;

const TRIP_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MEMBER_ID = /^[a-z0-9-]{1,40}$/;
const E164 = /^\+[1-9]\d{7,14}$/;
const AUDIENCES = ["all", "in", "maybe"];

/**
 * Reads the app's request. It carries the trip, the message, who gets it,
 * and, for "Send again to failed", the member ids to try; never a number.
 *
 * Inputs: body — the parsed JSON body.
 * Output: { ok: true, tripId, message (trimmed), audience, memberIds (or null) } or { ok: false }.
 * Examples (blast.test.mjs):
 *   { tripId: "t1", message: " Hi ", audience: "in" } → { ok: true, tripId: "t1", message: "Hi", audience: "in", memberIds: null, activityId: null }
 *   { tripId: "t1", message: "x".repeat(301), audience: "all" } → { ok: false }
 */
export function readRequest(body) {
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  const memberIds = body?.memberIds;
  const idsOk = memberIds === undefined || memberIds === null ||
    (Array.isArray(memberIds) && memberIds.every((id) => typeof id === "string" && MEMBER_ID.test(id)));
  const activityId = body?.activityId ?? null;
  const lineOk = activityId === null || (typeof activityId === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(activityId));
  if (!TRIP_ID.test(body?.tripId ?? "") || !message || message.length > MAX_MESSAGE || !AUDIENCES.includes(body?.audience) || !idsOk || !lineOk) {
    return { ok: false };
  }
  return { ok: true, tripId: body.tripId, message, audience: body.audience, memberIds: memberIds ?? null, activityId };
}

/**
 * The text a friend receives, as a person would write it (owner, 14 Dec
 * 2026: "if its the first text we should have a header otherwise no", "it
 * should try to look natural"): the sender's name and the message.
 * Inputs: message (trimmed), from (the sender's member name, optional).
 * Output: the text.
 * Examples (blast.test.mjs):
 *   smsText("Flights are booked!", "Olga") → "Olga: Flights are booked!"
 *   smsText("Flights are booked!")         → "Flights are booked!"
 */
export function smsText(message, from) {
  return from ? `${from}: ${message}` : message;
}

/** GSM-7's basic characters: a text made only of these is 160 characters a part, not 70. */
const GSM7 = new Set("@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà");
const NEAR = { "·": "&", "–": "-", "—": "-", "‘": "'", "’": "'", "“": '"', "”": '"' };

/**
 * The trip's name in GSM-7 only, for the header: "·" becomes "&", dashes
 * and curly quotes their plain forms, anything else outside GSM-7 goes.
 * The member's own words are never changed.
 * Inputs: name. Output: the name, spaces tidied.
 * Example (blast.test.mjs): gsmName("Bali · Koh Phangan 🌴") → "Bali & Koh Phangan"
 */
export function gsmName(name) {
  return [...name].map((c) => (GSM7.has(c) ? c : (NEAR[c] ?? ""))).join("").replace(/\s+/g, " ").trim();
}

/**
 * The header a number gets, as a text of its own, before its first message
 * from a trip (owner: "should be two texts basically the header then the
 * actual", "Use the app to message everyone, not reply here, with a huge
 * link"). It comes from a toll-free number the phone may flag, so it says
 * first whose it is, then what the number is for, the one action, and the
 * way out; it fits one 160-character GSM-7 part with the short link: a long
 * trip name is cut at a word to fit.
 * Inputs: tripName; link — the trip's short link (links.mjs).
 * Output: the text.
 * Example (blast.test.mjs): introText("Bali · Koh Phangan", "travel-ca8f9.web.app/t/abcde")
 *   → "Bali & Koh Phangan trip: texts from your crew come from this number. Open the trip to message everyone: travel-ca8f9.web.app/t/abcde Reply STOP to opt out."
 */
export function introText(tripName, link) {
  const rest = ` trip: texts from your crew come from this number. Open the trip to message everyone: ${link} Reply STOP to opt out.`;
  let name = gsmName(tripName) || "Our";
  while (name.length + rest.length > 160 && name.includes(" ")) name = name.slice(0, name.lastIndexOf(" "));
  if (name.length + rest.length > 160) name = name.slice(0, Math.max(1, 160 - rest.length));
  return name + rest;
}

/** The gap between two texts: the toll-free number takes about one text a second, and back-to-back sends come back throttled. */
export const SEND_GAP_MS = 1_100;
/** How many times a throttled text is tried again: AWS sends nothing and charges nothing for a throttled one. */
export const THROTTLE_TRIES = 3;

/**
 * Wraps a send so texts go out at most one per gap, and a text AWS
 * throttled is tried again after a longer wait (a throttled text was not
 * sent, so trying again can't send it twice). Anything else is returned as is.
 * Inputs: send (e164, text → result); wait (ms → promise); gap — ms between sends.
 * Output: a send with the same shape.
 * Examples (blast.test.mjs): two texts → the second waits the gap; a ThrottlingException then "sent" → "sent"
 */
export function pacedSend(send, wait, gap = SEND_GAP_MS) {
  let last = -Infinity;
  let clock = 0;
  return async (e164, text) => {
    let result;
    for (let attempt = 1; attempt <= THROTTLE_TRIES; attempt++) {
      const due = last + gap * attempt - clock;
      if (due > 0) {
        await wait(due);
        clock += due;
      }
      result = await send(e164, text);
      last = clock;
      if (!(result?.status === "refused" && result.reason === "ThrottlingException")) return result;
    }
    return result;
  };
}

/**
 * Sends one person their text: first the header when they have not had
 * it, then, only once the header was sent, the message. A header that was
 * refused or not confirmed stops there, and its result is the person's.
 * Inputs: send (e164, text → result); e164; header — introText's text, or null; message.
 * Output: { result, introduced } — introduced is true when the header went.
 * Examples (blast.test.mjs): a first text → two sends, header then message; a refused header → one send, the refusal
 */
export async function sendWithHeader(send, e164, header, message) {
  if (header) {
    const first = await send(e164, header);
    if (first?.status !== "sent") return { result: first, introduced: false };
  }
  return { result: await send(e164, message), introduced: header !== null };
}

/**
 * Remembers who has had a trip's header text, once it was sent, so later
 * texts go without it. Only the sender's service account writes
 * tripSecrets/{trip}/introduced (no rule lets a page write it). A failed
 * write is let go: that number gets the intro again next time.
 * Inputs: admin — server.mjs's client, or null (then nothing is kept); tripId; ids — members just introduced.
 * Output: nothing.
 * Examples (blast.test.mjs): RB's header sent → tripSecrets/t1/introduced/rb = true
 */
export async function markIntroduced(admin, tripId, ids) {
  if (!admin) return;
  await Promise.all(ids.map((id) => admin.put(`tripSecrets/${tripId}/introduced/${id}`, true)));
}

/**
 * Picks who gets a text from the numbers the sender read: everyone with a
 * number, or those who replied "I'm in" or "Maybe"; for a re-send, only
 * the ids asked for.
 *
 * Inputs: audience; phones — member id to { e164 }; members — member id to
 *   { reply }; memberIds — the ids asked for, or null for all.
 * Output: the member ids, sorted.
 * Examples (blast.test.mjs):
 *   recipients("maybe", { rb, lc }, { rb: in, lc: maybe }, null) → ["lc"]
 *   recipients("all", { rb, lc }, {}, ["lc", "zz"])              → ["lc"]   (an id with no number is left out)
 */
export function recipients(audience, phones, members, memberIds) {
  return Object.keys(phones ?? {})
    .filter((id) => audience === "all" || members?.[id]?.reply === audience)
    .filter((id) => !memberIds || memberIds.includes(id))
    .sort();
}

/**
 * Marks the Feed post a text went with, once at least one text was sent,
 * so the Feed shows its small megaphone (owner: "use HCI to show which
 * texts are sent to the group vs not"). Only the service account writes
 * `texted`; it writes only on a post that is there, as the post's own
 * write replaces the whole line.
 * Inputs: admin, or null (then nothing is marked); tripId; activityId, or null; results.
 * Output: nothing; a failed read or write leaves the post unmarked.
 * Examples (blast.test.mjs): one text sent for post p1 → trips/t1/activity/p1/texted = true; none sent → no mark
 */
export async function markTexted(admin, tripId, activityId, results) {
  if (!admin || !activityId || !results.some((r) => r.status === "sent")) return;
  const line = await admin.get(`trips/${tripId}/activity/${activityId}/kind`);
  if (line.ok && typeof line.value === "string") await admin.put(`trips/${tripId}/activity/${activityId}/texted`, true);
}

/**
 * Runs one "Text the crew" from start to end: checks the token, checks the
 * caller is a member (a device record) or an organizer of the trip, reads the trip's name, replies and
 * numbers with the caller's own token (the database rules decide what it
 * may read), then sends one text per
 * person, one after another. A send is paid, so nothing retries: each
 * person's result goes back to the caller, who may press "Send again to
 * failed". It logs counts and reason codes only: no message, no number,
 * no name, no trip id.
 *
 * Inputs: request — { token, body }; deps — verify (verifyIdToken), fetchFn
*   (fetch), onlyTo (test mode: when not empty, only these numbers get a
 *   text; the rest come back refused TEST_ONLY, nothing sent), send (e164, text → { status: "sent" } | { status: "refused",
 *   reason } | { status: "unconfirmed" }), now (a clock in ms), log, admin
 *   (server.mjs's client, or null: it reads and keeps who has had the
 *   intro; without it every text carries the intro).
 * Output: { status, body }. Every refusal before the first text has
 *   sent: false: 400 bad_request / no_recipients, 401 bad_token,
 *   403 not_member, 502 db_failed. Otherwise 200
 *   { ok: true, results: [{ memberId, status, reason? }] }.
 * Examples (blast.test.mjs, with a fake database and a fake send):
 *   a member, 2 numbers, the second refused       → 200; results sent, refused DESTINATION_PHONE_NUMBER_OPTED_OUT
 *   a device that has not joined                 → 403 not_member; nothing sent
 */
export async function textCrew({ token, body }, deps) {
  const { verify, fetchFn, send: sendNow, now = Date.now, log = () => {}, onlyTo = [], admin = null, wait = (ms) => new Promise((done) => setTimeout(done, ms)) } = deps;
  // One text at a time, about one a second, and a throttled text tried again (the number refused 5 of 6 back-to-back texts, 16 Dec 2026).
  const send = pacedSend(sendNow, wait);
  const refuse = (status, reason) => ({ status, body: { ok: false, sent: false, reason } });

  const request = readRequest(body);
  if (!request.ok) return refuse(400, "bad_request");
  const who = await verify(token, { fetchFn, now: now() });
  if (!who.ok) {
    log({ refused: "bad_token", why: who.reason });
    return refuse(401, "bad_token");
  }

  const db = database(fetchFn, token);
  const t = request.tripId;
  const [device, organizer] = await Promise.all([db.get(`trips/${t}/crew/devices/${who.uid}`), db.get(`trips/${t}/crew/organizers/${who.uid}`)]);
  if (!device.ok || !organizer.ok) return refuse(502, "db_failed");
  if (typeof device.value !== "string" && organizer.value !== true) return refuse(403, "not_member");

  const [phones, members, name] = await Promise.all([
    db.get(`tripSecrets/${t}/phones`),
    db.get(`trips/${t}/crew/members`),
    db.get(`trips/${t}/info/name`),
  ]);
  if (!phones.ok || !members.ok || !name.ok) return refuse(502, "db_failed");

  const ids = recipients(request.audience, phones.value, members.value, request.memberIds);
  if (ids.length === 0) return refuse(400, "no_recipients");


  const from = typeof device.value === "string" ? members.value?.[device.value]?.name : undefined;
  const tripName = typeof name.value === "string" ? name.value : "Our";
  const signed = typeof from === "string" ? from : undefined;
  const known = admin ? await admin.get(`tripSecrets/${t}/introduced`) : { ok: false };
  const introduced = known.ok ? (known.value ?? {}) : {};
  const started = now();
  const results = [];
  const fresh = [];
  let link = null;
  for (const id of ids) {
    const e164 = phones.value[id]?.e164;
    if (typeof e164 !== "string" || !E164.test(e164)) results.push({ memberId: id, status: "refused", reason: "NO_NUMBER" });
    else if (onlyTo.length > 0 && !onlyTo.includes(e164)) results.push({ memberId: id, status: "refused", reason: "TEST_ONLY" });
    else if (now() - started > SEND_BUDGET_MS) results.push({ memberId: id, status: "refused", reason: "TIME_UP" });
    else {
      const header = introduced[id] === true ? null : introText(tripName, (link ??= await shortLink(admin, t)));
      const sent = await sendWithHeader(send, e164, header, smsText(request.message, signed));
      if (sent.introduced) fresh.push(id);
      results.push({ memberId: id, ...sent.result });
    }
  }
  await markIntroduced(admin, t, fresh);
  await markTexted(admin, t, request.activityId, results);
  log({
    texts: results.length,
    sent: results.filter((r) => r.status === "sent").length,
    refused: results.filter((r) => r.status === "refused").map((r) => r.reason),
    unconfirmed: results.filter((r) => r.status === "unconfirmed").length,
  });
  return { status: 200, body: { ok: true, results } };
}

/**
 * The Realtime Database's REST API with the caller's ID token (auth=), so
 * the database rules apply to the sender exactly as to the caller's page.
 * Each call has 5 seconds and no retry.
 * Inputs: fetchFn, token. Output: get.
 * Examples: see textCrew.
 */
export function database(fetchFn, token) {
  const url = (path) => `${DATABASE_URL}/${path}.json?auth=${encodeURIComponent(token)}`;
  const call = async (path, init = {}) => {
    try {
      return await fetchFn(url(path), { ...init, signal: AbortSignal.timeout(5000) });
    } catch {
      return null;
    }
  };
  return {
    async get(path) {
      const response = await call(path);
      if (!response?.ok) return { ok: false };
      return { ok: true, value: await response.json().catch(() => null) };
    },
  };
}
