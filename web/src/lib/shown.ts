/**
 * Whether the trip page is on screen yet, or still under the splash (design
 * exception 64). The trip page opens under the splash: the hype page plays
 * over it in a frame while the app signs in, reads the trip and draws every
 * module underneath, and "OPEN THE TRIP" lifts the splash off a page that is
 * already drawn (app/splashScreen.ts). While the splash covers the page, the
 * friend sees none of it, so what they should see happen, the stamp coming
 * down, waits for the lift. Back from the trip brings the splash back, and
 * its button lifts it again. The app tells the splash when it has drawn
 * something (markDrawn), so a tap that comes earlier waits for it.
 *
 * This file imports nothing, so the page's inline start-up script
 * (app/splashScreen.ts, app/firstPaint.ts) and the app share it.
 */

/** The attribute on <html> while the splash covers the page. */
export const COVERED_ATTRIBUTE = "data-splash";
/** The window event at each lift of the splash. */
export const SHOWN_EVENT = "travel:shown";
/** The window event when the app has drawn the trip page (or its notice) under the splash. */
export const DRAWN_EVENT = "travel:drawn";

/**
 * Says whether the splash covers the page now.
 * Inputs: none. Output: true from the trip page's first paint until the splash lifts, and again after Back to it.
 * Examples (checked on the emulator):
 *   /trip/<id> loading, the splash playing  → true
 *   after "OPEN THE TRIP", or on a shared page → false
 */
export function covered(): boolean {
  return document.documentElement.hasAttribute(COVERED_ATTRIBUTE);
}

/**
 * Resolves once the page is on screen: at once when nothing covers it, else
 * at the splash's next lift.
 * Inputs: none. Output: a promise with no value.
 * Examples (checked on the emulator):
 *   a shared page, or the trip page after the lift → resolved
 *   the trip page under the splash                → resolves at the tap on "OPEN THE TRIP"
 */
export function whenShown(): Promise<void> {
  if (!covered()) return Promise.resolve();
  return new Promise((shown) => window.addEventListener(SHOWN_EVENT, () => shown(), { once: true }));
}

/**
 * Calls listener at every lift of the splash: the first one, and each one
 * after Back brought the splash back.
 * Inputs: listener. Output: a function that stops it.
 * Examples (checked on the emulator): the stamp comes down at each "OPEN THE TRIP"
 */
export function onShown(listener: () => void): () => void {
  window.addEventListener(SHOWN_EVENT, listener);
  return () => window.removeEventListener(SHOWN_EVENT, listener);
}

/**
 * Tells the splash that the app has drawn the trip page, or its notice, so
 * a tap on "OPEN THE TRIP" no longer waits. Calling it again does nothing new.
 * Inputs: none. Output: none.
 * Examples (checked on the emulator): the trip ready under the splash → a tap lifts it at once
 */
export function markDrawn(): void {
  if (drawnMarked) return;
  drawnMarked = true;
  window.dispatchEvent(new Event(DRAWN_EVENT));
}

let drawnMarked = false;
