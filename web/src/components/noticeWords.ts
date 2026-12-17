import type { WriteFailure } from "../lib/db";

/**
 * The words of the notices that say something did not work, in one place,
 * so "No connection" shows only when the connection is gone. A write never
 * fails for being offline (the SDK holds it and sends it later), so a
 * write that comes back failed was not saved, whatever broke.
 */

/** A write that came back without landing. */
export const NOT_SAVED = "This was not saved.";

/** The page has had no link for 5 seconds (lib/connection.ts). */
export const NO_CONNECTION = "No connection";

/**
 * The words for a write that came back without landing.
 *
 * Inputs: reason — from lib/db.ts; refused — the words for a refusal where
 * the page knows why (a friend who has not joined), else "This was not saved.".
 * Output: the line to show.
 * Examples:
 *   failureWords("failed")                                 → "This was not saved."
 *   failureWords("refused", "Join the trip to make tags.") → "Join the trip to make tags."
 *   failureWords("failed", "Join the trip to make tags.")  → "This was not saved."
 */
export function failureWords(reason: WriteFailure, refused = NOT_SAVED): string {
  return reason === "refused" ? refused : NOT_SAVED;
}

/**
 * The words for a write still waiting for its answer after 5 seconds. It
 * lands when it can, so the line says why it waits, not that it failed.
 *
 * It never says "No connection" (owner, 16 Dec 2026: "just never show the
 * banner, its always fake").
 * Inputs: none (the page's offline state is not used any more).
 * Output: the line to show.
 * Examples:
 *   waitWords() → "Still saving…"
 */
export function waitWords(): string {
  return "Still saving…";
}

/**
 * The words for a trip that did not load: sign-in failed three times, or
 * the trip's read was refused. The SDK's code shows under them.
 *
 * Inputs: code — the SDK's error code.
 * Output: the line to show.
 * Examples:
 *   tripFailureWords("auth/network-request-failed") → "No connection"
 *   tripFailureWords("PERMISSION_DENIED")           → "The trip did not load."
 */
export function tripFailureWords(code: string): string {
  return code === "auth/network-request-failed" ? NO_CONNECTION : "The trip did not load.";
}
