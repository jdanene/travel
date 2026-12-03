import type { Trip } from "../types/trip";

/**
 * The last trip this device saw, kept on the device so the page never waits
 * on the network to draw (design exception 64; owner, 3 Dec 2026: "no lag at
 * all"). The page's first paint (app/firstPaint.ts) and the app's first
 * render (lib/useTrip.ts) draw from it, under the splash or on a refresh, a
 * new tab or a shared link; the live trip then replaces it. It is kept per
 * trip, at any age, in localStorage, and rewritten as the live trip changes,
 * at most once every WRITE_EVERY_MS and once more as the page is hidden.
 * A full or blocked storage only means there is no copy.
 */

/** Where a trip's copy lives. */
export const cacheKey = (tripId: string) => `travel.cache.${tripId}`;

/** The slowest the copy follows the live trip; the page's hiding writes what is left. */
const WRITE_EVERY_MS = 10_000;

/** What is kept: which trip, the device's uid when it was read, and the trip. */
export interface CachedTrip {
  tripId: string;
  uid: string;
  trip: Trip;
}

/**
 * Reads a kept copy: it must be this trip's and hold a uid and a trip. Its age does not matter.
 * Inputs: saved — the text under cacheKey(tripId), or null; tripId — the trip in the address.
 * Output: the copy, or null.
 * Examples (each is a test in tripCache.test.ts):
 *   a copy of this trip, a week old   → the copy
 *   a copy of another trip            → null
 *   text that is not a copy, or none  → null
 */
export function cachedTrip(saved: string | null, tripId: string): CachedTrip | null {
  if (saved === null) return null;
  let copy: Partial<CachedTrip> | null;
  try {
    copy = JSON.parse(saved) as Partial<CachedTrip> | null;
  } catch {
    return null;
  }
  if (!copy || typeof copy !== "object" || copy.tripId !== tripId || typeof copy.uid !== "string" || !copy.trip || typeof copy.trip !== "object")
    return null;
  return copy as CachedTrip;
}

/**
 * Reads this trip's copy from the device. A copy that is not one (broken by
 * hand, or by an older page) is dropped, so the next load does not read it again.
 * Inputs: tripId. Output: the copy, or null; blocked storage counts as none.
 * Examples (checked on the emulator): a second visit → the trip as the last visit left it
 */
export function readTrip(tripId: string): CachedTrip | null {
  try {
    const saved = window.localStorage.getItem(cacheKey(tripId));
    const copy = cachedTrip(saved, tripId);
    if (saved !== null && copy === null) window.localStorage.removeItem(cacheKey(tripId));
    return copy;
  } catch {
    return null;
  }
}

/**
 * Keeps the live trip as this trip's copy: the first one at once, then at
 * most once every WRITE_EVERY_MS, and whatever is waiting when the page is
 * hidden or left. Only the latest trip is written.
 * Inputs: the trip id, the device's uid, the trip. Output: none.
 * Examples (checked on the emulator): the trip's first answer → travel.cache.<id> written; a vote 2 s later → written 10 s after the first
 */
export function keepTrip(tripId: string, uid: string, trip: Trip): void {
  waiting = { tripId, uid, trip };
  listenForHide();
  if (timer !== undefined) return;
  timer = window.setTimeout(flush, Math.max(0, lastWrite + WRITE_EVERY_MS - Date.now()));
}

/**
 * Drops this trip's copy, for a trip that no longer exists.
 * Inputs: tripId. Output: none.
 * Examples (checked on the emulator): the trip removed → the next load waits for the network, as a new device does
 */
export function forgetTrip(tripId: string): void {
  if (waiting?.tripId === tripId) waiting = null;
  try {
    window.localStorage.removeItem(cacheKey(tripId));
  } catch {
    // Nothing was kept.
  }
}

let waiting: CachedTrip | null = null;
let timer: number | undefined;
let lastWrite = 0;
let listening = false;

/** Writes the waiting copy now. A full or blocked storage keeps nothing; the older copy, if any, stays. */
function flush(): void {
  window.clearTimeout(timer);
  timer = undefined;
  if (!waiting) return;
  const copy = waiting;
  waiting = null;
  lastWrite = Date.now();
  try {
    window.localStorage.setItem(cacheKey(copy.tripId), JSON.stringify(copy));
  } catch {
    // No room, or no storage: the next visit waits for the network.
  }
}

/** Writes what is waiting as the page is hidden or left, so a phone that closes the tab keeps the latest trip. */
function listenForHide(): void {
  if (listening) return;
  listening = true;
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
}
