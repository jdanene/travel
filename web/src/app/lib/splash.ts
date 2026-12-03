/**
 * The splash comes first (owner, 23 Nov 2026: "I should not be able to get
 * to the admin page without going through the splash", and "If I refresh it
 * should go back to the splash"). The trip page plays the splash over itself
 * (app/splashScreen.ts, exception 64), except straight after a splash on its
 * own page (/hype/1/?t=<id>): that splash's "OPEN THE TRIP" saves a one-time
 * pass, the time of the tap, in this tab's sessionStorage under this key
 * (public/assets/hype.js writes the same key), and the trip page spends it on
 * load, so it shows no second splash.
 */
export const splashKey = (tripId: string) => `travel.splash.${tripId}`;

/** How long a pass lasts: long enough for a slow phone to load the app, too short to reuse later. */
const PASS_MS = 60_000;

/**
 * Says whether a pass from the splash lets this load open the trip without
 * the splash over it: the tap happened in the last minute. A pass the tab never spent (a tap that opened
 * a new tab, say) is no good later.
 *
 * Inputs: tapped — what the splash saved under splashKey(tripId): the time
 * of the tap in milliseconds, as text; null when there is no pass.
 * now — the time now, in milliseconds.
 * Output: true when the tap is at most a minute old.
 * Examples (each is a test in splash.test.ts):
 *   tapped 2 seconds ago   → true
 *   tapped 2 minutes ago   → false (a stale pass)
 *   no pass                → false
 */
export function passIsFresh(tapped: string | null, now: number): boolean {
  if (tapped === null) return false;
  const age = now - Number(tapped);
  return age >= 0 && age <= PASS_MS;
}
