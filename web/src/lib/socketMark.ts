/**
 * The Firebase SDK's mark of a failed socket, and the one rule this app keeps about it: leaving a page is not a
 * network failure. The SDK (@firebase/database 1.0.10, WebSocketConnection) writes the mark to localStorage the
 * moment it opens a socket and removes it once the socket has answered twice. A tap on "OPEN THE TRIP" while the
 * splash's one read is in flight unloads the splash in that gap and leaves the mark. The trip page's SDK then
 * starts on the slow long-poll fallback in place of the socket, and on a phone that can outlast the 5-second clock
 * in useTrip.ts and show "No connection". This file imports nothing; only the splash's prewarm script uses it.
 * It never touches a mark that was there before the read (a real earlier failure), nor one a read leaves after it
 * ends: the SDK's verdict stands.
 */

/** The SDK's localStorage key: its prefix "firebase:" and its name "previous_websocket_failure". */
const MARK = "firebase:previous_websocket_failure";

/**
 * Runs one read and, if the page is left before the read ends, removes the mark the read's own socket wrote.
 * The first leave ends the rule: a page restored from the back-forward cache and left again keeps its mark,
 * because another page may have written a real failure in between.
 * Inputs: read — starts the read; called at once, after the mark is checked.
 * Output: the read's own promise, value or failure unchanged. Blocked storage (Safari) makes the rule do nothing.
 * Examples (each is a test in socketMark.test.ts):
 *   no mark before, the page left mid-read   → the mark is gone
 *   no mark before, the page left after it   → the mark as the SDK left it
 *   a mark before, the page left mid-read    → the mark is kept
 */
export async function unmarkOnLeave<T>(read: () => Promise<T>): Promise<T> {
  const markedBefore = quietly((storage) => storage.getItem(MARK) !== null, true);
  const unmark = () => quietly((storage) => storage.removeItem(MARK), undefined);
  if (!markedBefore) window.addEventListener("pagehide", unmark, { once: true });
  try {
    return await read();
  } finally {
    window.removeEventListener("pagehide", unmark);
  }
}

/** Runs one localStorage step. Where the browser blocks storage the step throws, and this returns the fallback. */
function quietly<T>(step: (storage: Storage) => T, fallback: T): T {
  try {
    return step(window.localStorage);
  } catch {
    return fallback;
  }
}
