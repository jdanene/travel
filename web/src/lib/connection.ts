import { goOffline, goOnline, onValue, ref } from "firebase/database";
import { useSyncExternalStore } from "react";
import { database } from "./firebase";

/**
 * Whether the page should say "No connection", for the whole page. One
 * listener on `.info/connected` feeds every reader: the trip page's banner
 * (through useTrip) and the notices under a slow save (WriteNotice), so the
 * two never disagree.
 *
 * The page is offline when the link has been down for 5 seconds while the
 * page is in sight and the browser itself reports no network, or for 20
 * seconds when the browser says it has one: a phone coming back from the
 * background on a slow cell link often takes more than 5 seconds to
 * reconnect, and the banner then lied (owner, 16 Dec 2026: "that no
 * connection banner still shows up"). A hidden tab's clock waits: the SDK puts off its
 * reconnect while the tab is hidden and makes it as the tab comes back, so
 * the friend who returns gets a fresh 5 seconds, not a notice at once. Once
 * shown, "No connection" stays until the link is back.
 *
 * A socket can also die without a word, after a laptop's sleep or a change
 * of network: the SDK still thinks it is connected, and writes wait. So when
 * the page comes back after more than 30 seconds out of sight, or the
 * browser says the network is back, the SDK drops its socket and makes a
 * new one. Queued writes go out on the new one; a transaction already sent
 * on the old one fails, as it would on any lost link.
 *
 * This module does not decide what a failed write means; components/
 * noticeWords.ts does.
 */

/** How long the link may be down, with the page in sight, before the page says so: short when the browser reports no network, long when it says it has one. */
const GRACE_MS = 5000;
const GRACE_ONLINE_MS = 20_000;

/** A hide longer than this may have left a dead socket behind. */
const LONG_HIDE_MS = 30_000;

let offline = false;
let connected = false;
let started = false;
let graceTimer: ReturnType<typeof setTimeout> | undefined;
let hiddenAt: number | null = null;
const watchers = new Set<(offline: boolean) => void>();

function setOffline(next: boolean) {
  if (offline === next) return;
  offline = next;
  watchers.forEach((watcher) => watcher(next));
}

// Called on every change of the link or of the tab's visibility.
function settle() {
  clearTimeout(graceTimer);
  if (connected) return setOffline(false);
  if (offline || document.hidden) return;
  graceTimer = setTimeout(() => setOffline(true), navigator.onLine === false ? GRACE_MS : GRACE_ONLINE_MS);
}

// A fresh socket: the old one may be dead while the SDK still trusts it.
function reconnect() {
  goOffline(database);
  goOnline(database);
}

function onVisibility() {
  if (document.hidden) {
    hiddenAt = Date.now();
    return settle();
  }
  const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
  hiddenAt = null;
  if (away > LONG_HIDE_MS) reconnect();
  settle();
}

// The one listener, made by the first reader and kept for the page's life.
function start() {
  if (started) return;
  started = true;
  if (document.hidden) hiddenAt = Date.now();
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("online", () => {
    reconnect();
    settle();
  });
  // The browser saying the network is gone shortens the wait to GRACE_MS.
  window.addEventListener("offline", settle);
  onValue(ref(database, ".info/connected"), (snapshot) => {
    connected = snapshot.val() === true;
    settle();
  });
  settle();
}

/**
 * Calls back each time the page goes offline or comes back, and once now.
 *
 * Inputs: onChange — given true when the page should say "No connection".
 * Output: a function that stops the calls.
 * Examples (checked on the emulator, not in a test):
 *   the page opens, the emulator running        → onChange(false)
 *   the emulator stopped, the tab in sight, 5 s → onChange(true)
 *   the emulator stopped while the tab is hidden, the tab shown, the emulator back within 5 s → never onChange(true)
 */
export function watchOffline(onChange: (offline: boolean) => void): () => void {
  start();
  watchers.add(onChange);
  onChange(offline);
  return () => watchers.delete(onChange);
}

/**
 * The same answer as watchOffline, for a component.
 *
 * Inputs: none.
 * Output: true while the page should say "No connection".
 * Examples (checked on the emulator): a rename with the emulator stopped → true after 5 s
 */
export function useOffline(): boolean {
  return useSyncExternalStore(
    (changed) => {
      start();
      watchers.add(changed);
      return () => watchers.delete(changed);
    },
    () => offline,
  );
}
