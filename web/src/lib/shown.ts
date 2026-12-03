/**
 * Whether this page is on screen yet. While the splash plays, Chrome may
 * load and draw the trip page out of sight (a prerender the splash asks for
 * with Speculation Rules, public/assets/hype.js); the tap then shows it at
 * once. Until it is shown, nothing may happen that the friend would notice
 * or that changes the trip: no database write, no sound or buzz, no stamp
 * coming down unseen. Code that does such things waits for whenShown().
 * A browser without prerendering, and every page Chrome did not prerender,
 * is shown from the start. This file imports nothing, so the page's first
 * paint (app/firstPaint.ts, inlined in index.html) can use it too.
 */

/**
 * Says whether the page is being prerendered: drawn, out of sight, before the tap.
 * Inputs: none. Output: true until the tap shows the page; false on a normal load.
 * Examples (checked in Chrome on the emulator):
 *   the trip page the splash prerendered, before the tap → true
 *   a direct /trip/<id> load, or any load in Safari      → false
 */
export function prerendering(): boolean {
  return (document as Document & { prerendering?: boolean }).prerendering === true;
}

/**
 * Resolves once the page is on screen: at once on a normal load, and at the
 * tap (Chrome's prerenderingchange) for a page the splash prerendered. A
 * prerender Chrome throws away never resolves, and its page goes with it.
 * Inputs: none. Output: a promise with no value.
 * Examples (each is a test in shown.test.ts; checked in Chrome on the emulator too):
 *   a normal load                → resolved
 *   the prerendered trip page    → resolves at the tap on "OPEN THE TRIP", not before
 */
export function whenShown(): Promise<void> {
  if (!prerendering()) return Promise.resolve();
  return new Promise((shown) => document.addEventListener("prerenderingchange", () => shown(), { once: true }));
}
