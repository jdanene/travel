import { read, type ReadResult } from "./db";
import { idToken } from "./firebase";
import * as paths from "./paths";
import type { MemberId } from "../types/trip";

/*
 * Texts to the crew: the organizer's "Text the crew" sheet and any member's
 * "Feed + text" in the Feed (design exception 73) send through here. The
 * sender (services/travel-texts/blast.mjs) holds the same rules and
 * decides; these copies draw the preview, the count and the results, so a
 * change here must be made there too.
 */

/** Who a text goes to, as the sender reads it: everyone with a number, or those who replied "I'm in" or "Maybe". */
export type Audience = "all" | "in" | "maybe";

/** The longest message, the most people one text may reach, and AWS's price cap per text (MapPack's MaxPrice). */
export const MAX_MESSAGE = 300;
export const MAX_RECIPIENTS = 30;
export const MAX_PRICE_USD = 0.15;

/** The site the short trip link points at. */
export const SITE = "travel-ca8f9.web.app";

/**
 * Makes the text a friend receives, as the sender writes it: the sender's
 * member name and the message, as a person would text it. The first text a
 * number gets from a trip also starts with one intro line (the trip, how to
 * answer, its link, how to opt out), which the preview leaves out.
 *
 * Inputs: message — as typed (trimmed here); from — the sender's member name, when they have one.
 * Output: the text.
 * Examples (checked on the emulator):
 *   smsText(" Flights are booked! ", "Dom") → "Dom: Flights are booked!"
 *   smsText("", "Dom")                     → "Dom: …"
 *   smsText("Hi")                          → "Hi"
 */
export function smsText(message: string, from?: string): string {
  const words = message.trim() || "…";
  return from ? `${from}: ${words}` : words;
}


/**
 * Says in plain words why AWS refused one text, from its reason code. An
 * unknown code is shown as it is, so nothing is hidden.
 *
 * Inputs: code — the sender's reason for one recipient.
 * Output: words for the results list.
 * Examples (checked by hand):
 *   refusalWords("DESTINATION_PHONE_NUMBER_OPTED_OUT") → "Replied STOP"
 *   refusalWords("SomethingNew")                       → "SomethingNew"
 */
export function refusalWords(code: string | undefined): string {
  const words: Record<string, string> = {
    DESTINATION_PHONE_NUMBER_OPTED_OUT: "Replied STOP",
    DESTINATION_PHONE_NUMBER_NOT_VERIFIED: "Not verified while AWS texting is in its sandbox",
    PRICE_OVER_THRESHOLD: "Costs more than $0.15 to send",
    DESTINATION_COUNTRY_BLOCKED: "Can't text this country",
    ThrottlingException: "AWS was busy",
    NO_CONNECTION: "AWS was not reached",
    TIME_UP: "Not tried: the send ran out of time",
    NO_NUMBER: "No number on file any more",
    MONTHLY_SPEND_LIMIT_REACHED_FOR_TEXT: "The monthly texting budget is spent",
  };
  return (code && words[code]) ?? code ?? "Refused";
}


/** The sender (services/travel-texts). A public endpoint; it holds no secret and checks the caller's token. */
const TEXTS_URL: string | undefined = import.meta.env.VITE_TEXTS_URL;

/** The sender gives itself 90 seconds for 30 texts; the page waits a little longer. */
const TIMEOUT_MS = 100_000;

/** What happened to one text: sent, refused by AWS (nothing spent), or unknown (it may have gone). */
export interface TextResult {
  memberId: MemberId;
  status: "sent" | "refused" | "unconfirmed";
  reason?: string;
}

export type SendOutcome =
  | { ok: true; results: TextResult[]; textsToday: number }
  /** The sender said no before sending anything: its reason ("daily_cap", "not_organizer", …). */
  | { ok: false; kind: "refused"; reason: string }
  /** No answer: the texts may or may not have gone. */
  | { ok: false; kind: "unknown"; reason: string }
  /** The call never left: nothing was sent. */
  | { ok: false; kind: "notSent"; reason: string };

/**
 * Asks the sender to text the crew. It sends the organizer's ID token, the
 * message and who gets it, never a phone number: the sender reads the
 * numbers itself. A send is paid, so nothing here retries; the sheet
 * offers "Send again to failed" by hand, and the Feed never retries.
 *
 * Inputs: the trip, the message, the audience, and optionally the member
 * ids to text (the failed ones, for "Send again to failed").
 * Output: each recipient's result and the trip's texts so far today, or
 * why nothing was sent, or "unknown" when no answer came back in 100 s.
 * Examples (checked against the deployed sender):
 *   an organizer, "all", two numbers saved → { ok: true, results: [{ memberId: "lc", status: "sent" }, …], textsToday: 1 }
 *   a sixth text the same day              → { ok: false, kind: "refused", reason: "daily_cap" }
 */
export async function textCrew(tripId: string, message: string, audience: Audience, memberIds?: MemberId[]): Promise<SendOutcome> {
  if (!TEXTS_URL) return { ok: false, kind: "notSent", reason: "not_set_up" };
  const token = await idToken().catch(() => null);
  if (!token) return { ok: false, kind: "notSent", reason: "signed_out" };
  let response: Response;
  try {
    response = await fetch(TEXTS_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ tripId, message, audience, memberIds }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    // Offline, the request never left. Any other failure (a timeout, a dropped answer) may come after the texts went.
    return navigator.onLine ? { ok: false, kind: "unknown", reason: "no_answer" } : { ok: false, kind: "notSent", reason: "no_connection" };
  }
  const answer = (await response.json().catch(() => null)) as
    | { ok?: boolean; sent?: boolean; reason?: string; results?: TextResult[]; textsToday?: number }
    | null;
  if (answer?.ok === true && Array.isArray(answer.results)) {
    // The sender's test mode (TEXTS_ONLY_TO) skips everyone else: they were never tried, so they are not shown.
    return { ok: true, results: answer.results.filter((r) => r.reason !== "TEST_ONLY"), textsToday: answer.textsToday ?? 0 };
  }
  // The sender marks every refusal made before the first text with sent: false.
  if (answer?.ok === false && answer.sent === false && typeof answer.reason === "string") return { ok: false, kind: "refused", reason: answer.reason };
  // Lambda's own throttle answers 429 before the sender runs: nothing was sent.
  if (response.status === 429 && answer?.ok === undefined) return { ok: false, kind: "notSent", reason: "busy" };
  return { ok: false, kind: "unknown", reason: answer?.reason ?? `status ${response.status}` };
}

/** The sender's reasons for sending nothing, in the app's words. */
const REFUSED: Record<string, string> = {
  daily_cap: "This trip has sent its 5 texts for today. Try again tomorrow.",
  too_many: `At most ${MAX_RECIPIENTS} people per text.`,
  not_member: "Only people on the trip can text the crew.",
  not_organizer: "Only an organizer can text the crew.",
  bad_token: "Your sign-in has expired. Reload the page and try again.",
  no_recipients: "Nobody in this group has a number.",
  db_failed: "The sender could not read the trip. Nothing was sent.",
  bad_request: "The sender could not read the message. Nothing was sent.",
  no_connection: "No connection. Nothing was sent.",
  not_set_up: "Texting is not set up yet. Nothing was sent.",
  signed_out: "This device is not signed in. Reload the page.",
  busy: "Another text is sending. Nothing was sent; try again in a minute.",
};

/** What a failed send says: no answer may mean texts went; a refusal says why, an unknown reason shows as itself. */
export function sendProblem(outcome: Exclude<SendOutcome, { ok: true }>): { text: string; detail?: string } {
  if (outcome.kind === "unknown") {
    return { text: "No answer from the sender. Some texts may have gone out: ask the crew before you send again.", detail: outcome.reason };
  }
  return { text: REFUSED[outcome.reason] ?? "Nothing was sent.", detail: REFUSED[outcome.reason] ? undefined : outcome.reason };
}

/** A member's phone for trip texts, as stored. */
export interface SavedPhone {
  e164: string;
  at: number;
}

/**
 * Reads every member's phone, for the count of who a text would reach.
 * The rules let any member or organizer read them; the app shows how many,
 * never a number.
 * Inputs: the trip.
 * Output: member id to saved phone (value null when nobody added one), or the failure.
 * Examples (checked on the emulator): a member → { ok: true, value: { rb: {…}, lc: {…} } }; a device that has not joined → refused
 */
export function readPhones(tripId: string): Promise<ReadResult<Record<MemberId, SavedPhone>>> {
  return read<Record<MemberId, SavedPhone>>(paths.phones(tripId));
}

/**
 * Whether texts reach this member's own saved number, or turns them back
 * on: AWS keeps a number that replied STOP on its opt-out list, and the
 * sender looks at or clears the caller's own number only (owner, 14 Dec
 * 2026: "if someone wants opt back in do something in app").
 * Inputs: the trip; action — "optStatus" to look, "optIn" to turn texts on.
 * Output: { ok: true, optedOut } or { ok: false } for any failure.
 * Examples (optout.test.mjs covers the sender): RB replied STOP → optStatus { ok: true, optedOut: true }; optIn → { ok: true, optedOut: false }
 */
export async function textsOpt(tripId: string, action: "optStatus" | "optIn"): Promise<{ ok: true; optedOut: boolean } | { ok: false }> {
  const token = TEXTS_URL ? await idToken().catch(() => null) : null;
  if (!TEXTS_URL || !token) return { ok: false };
  try {
    const response = await fetch(TEXTS_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ tripId, action }),
      signal: AbortSignal.timeout(15_000),
    });
    const answer = (await response.json().catch(() => null)) as { ok?: boolean; optedOut?: boolean } | null;
    return answer?.ok === true && typeof answer.optedOut === "boolean" ? { ok: true, optedOut: answer.optedOut } : { ok: false };
  } catch {
    return { ok: false };
  }
}
