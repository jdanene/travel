import { COVERED_ATTRIBUTE, DRAWN_EVENT, SHOWN_EVENT } from "../lib/shown";
import { readRoute } from "./lib/route";
import { passIsFresh, splashKey } from "./lib/splash";

/** The two winning hype pages (docs/hype-brief.md, item 9). Each opening picks one at random, as "/" does. */
const HYPE_PAGES = ["/hype/1/", "/hype/13/"];
/** How long a tap waits for the app's first drawing before the splash lifts anyway, so a broken app never traps it. */
const TAP_WAITS_MS = 3000;
/** How long a tap that comes before the page's fonts waits for them, so the stamp never lands in a stand-in face. */
const FONTS_WAIT_MS = 300;
/** How long the splash has to show its button; a splash that has not by then gives way to the trip. */
const SPLASH_WAITS_MS = 6000;
/** When the lifted splash, faded out in 180 ms by index.html's .splash.lifting, leaves the page: after the stamp has landed, so tearing down its clips never stalls it. */
const REMOVE_AFTER_MS = 1200;
/** Marks the history entry the splash plays on. The lift adds the trip's own entry after it, so Back returns here. */
const SPLASH_ENTRY = "travelSplash";

/** What the hype page in the frame calls (public/assets/hype.js, enter()). */
export interface SplashHost {
  /** The splash shows its "OPEN THE TRIP" button. */
  ready(): void;
  /** "OPEN THE TRIP" was tapped. */
  open(): void;
}

/**
 * The splash plays over the trip page, so its button opens a page that is
 * already drawn, with no page load at all (design exception 64; owner,
 * 3 Dec 2026: "i also want no lag from the time we click splash to open
 * trip still seeing that black", "no lag at all"). index.html runs it inline,
 * before the app's code, from vite.config.ts (firstPaint()).
 *
 * On /trip/<id>, unless the splash's own page has just sent the friend here
 * (its one-time pass, lib/splash.ts), it puts the hype page, 1 or 13 at
 * random, in a frame over the whole window, and marks the page covered
 * (lib/shown.ts): <html data-splash>, the app inert under it. The app starts
 * as usual underneath. The hype page's "OPEN THE TRIP" calls open(): the
 * splash's clips stop, it fades out in 180 ms and leaves the page once
 * the stamp has landed, the stamp comes down at once, and a history entry
 * for the trip is added, so Back brings the
 * splash back, and its button lifts it again, as Back from the trip page
 * returned to the splash before. Back from another site, which restores the
 * page as it was, brings it back too.
 *
 * A tap before the app has drawn anything (lib/shown.ts, markDrawn) waits
 * for that drawing, and for the fonts if they are not in (FONTS_WAIT_MS at
 * most), with the button pressed; after TAP_WAITS_MS it lifts anyway. A
 * splash that does not show its button (an error page, no network, a
 * script that failed) gives way to the trip at once when its frame has
 * loaded, or after SPLASH_WAITS_MS. With reduced motion the splash goes
 * without a fade.
 *
 * Inputs: none. It reads the address and this tab's sessionStorage.
 * Output: true when the splash covers the page; window.travelSplash then
 * holds the SplashHost.
 * Examples (checked on the iPhone simulator and in Chrome on the emulator):
 *   /trip/<id>, from the crew link (/?t=<id>) or a refresh  → the splash over the trip; its button shows the drawn trip
 *   /trip/<id> after the button of /hype/1/?t=<id>          → false; the trip, no splash
 *   /trip/<id>/polls/<pollId>                               → false
 *   Back from the trip                                      → the splash again; Back again leaves the site
 *   the hype page answers 404                               → the trip as soon as the frame has loaded
 */
export function showSplash(): boolean {
  const route = readRoute(window.location.pathname);
  if (route?.page !== "trip" || passSpent(route.tripId)) return false;
  const { tripId } = route;
  const html = document.documentElement;
  const app = document.getElementById("root");
  let frame: HTMLIFrameElement | null = null;
  let tapped = false;
  let shownButton = false;
  let watchdog: number | undefined;
  let drawn = false;
  window.addEventListener(DRAWN_EVENT, () => (drawn = true), { once: true });

  const cover = () => {
    if (frame) return;
    const next = document.createElement("iframe");
    next.className = "splash";
    next.title = "TRAVEL";
    next.src = `${HYPE_PAGES[Math.floor(Math.random() * HYPE_PAGES.length)]}?${new URLSearchParams({ t: tripId })}`;
    // A splash that never shows its button gives way to the trip.
    next.addEventListener("load", () => frame === next && !shownButton && lift(false));
    watchdog = window.setTimeout(() => frame === next && !shownButton && lift(false), SPLASH_WAITS_MS);
    frame = next;
    tapped = false;
    shownButton = false;
    html.setAttribute(COVERED_ATTRIBUTE, "");
    if (app) app.inert = true;
    document.body.append(next);
  };

  const lift = (addEntry: boolean) => {
    const gone = frame;
    if (!gone) return;
    frame = null;
    window.clearTimeout(watchdog);
    html.removeAttribute(COVERED_ATTRIBUTE);
    if (app) app.inert = false;
    if (addEntry && window.history.state?.[SPLASH_ENTRY] === true) {
      const { [SPLASH_ENTRY]: _splash, ...trip } = window.history.state as Record<string, unknown>;
      window.history.pushState(trip, "");
    }
    // Its clips and music stop at the tap; the frame itself goes once the stamp has landed, out of reach until then.
    gone.inert = true;
    try {
      gone.contentDocument?.querySelectorAll("video").forEach((clip) => {
        clip.muted = true;
        clip.pause();
      });
    } catch {
      // A frame that never loaded has nothing playing.
    }
    // The page under the splash is drawn: what should be seen happening starts now (the stamp, lib/shown.ts).
    window.dispatchEvent(new Event(SHOWN_EVENT));
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return gone.remove();
    gone.classList.add("lifting");
    window.setTimeout(() => gone.remove(), REMOVE_AFTER_MS);
  };

  const host: SplashHost = {
    ready: () => {
      shownButton = true;
      window.clearTimeout(watchdog);
    },
    open: () => {
      const tappedFrame = frame;
      if (!tappedFrame || tapped) return;
      tapped = true;
      const go = () => frame === tappedFrame && lift(true);
      window.setTimeout(go, TAP_WAITS_MS);
      void appDrawn().then(fontsIn).then(go);
    },
  };

  const appDrawn = () => (drawn ? Promise.resolve() : new Promise<void>((done) => window.addEventListener(DRAWN_EVENT, () => done(), { once: true })));

  (window as Window & { travelSplash?: SplashHost }).travelSplash = host;
  // Back to the splash's entry covers the page again; Forward, or Back from the full-screen map, lifts it.
  window.addEventListener("popstate", () => (window.history.state?.[SPLASH_ENTRY] === true ? cover() : lift(false)));
  window.addEventListener("pageshow", (event) => event.persisted && cover());
  window.history.replaceState({ ...window.history.state, [SPLASH_ENTRY]: true }, "");
  cover();
  return true;
}

/** Takes the splash's one-time pass for this trip from this tab: true when the splash's own page just sent the friend here. */
function passSpent(tripId: string): boolean {
  try {
    const tapped = window.sessionStorage.getItem(splashKey(tripId));
    window.sessionStorage.removeItem(splashKey(tripId));
    return passIsFresh(tapped, Date.now());
  } catch {
    // Blocked storage: the splash plays over the trip, and its button lifts it, so nothing traps the friend.
    return false;
  }
}

/** The page's fonts, if they are not in yet: FONTS_WAIT_MS at most. */
function fontsIn(): Promise<void> {
  const fonts = document.fonts;
  if (!fonts || fonts.status === "loaded") return Promise.resolve();
  return Promise.race([fonts.ready.then(() => undefined), new Promise<void>((done) => window.setTimeout(done, FONTS_WAIT_MS))]);
}
