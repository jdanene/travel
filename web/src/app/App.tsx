import { useEffect, useLayoutEffect, useRef } from "react";
import { Notice } from "../components/Notice";
import { prerendering, whenShown } from "../lib/shown";
import { readRoute } from "./lib/route";
import { splashAddress } from "./lib/splash";
import { SharedPage } from "./SharedPage";
import { TripPage } from "./TripPage";

const route = readRoute(window.location.pathname);
// The trip page's id; the shared pages open without the splash and never spend its pass.
const tripId = route?.page === "trip" ? route.tripId : null;
// Decided once per page load, outside React: the splash's pass is spent by the first read. A trip page the splash
// prerendered decides at the tap that shows it, since the tap writes the pass after the prerender began.
const splash = tripId && !prerendering() ? splashAddress(tripId, window.location.search) : null;
const splashAtTap = tripId && prerendering() ? whenShown().then(() => splashAddress(tripId, window.location.search)) : null;
// The page's first paint already showed the trip's top, drawn from the splash's snapshot (firstPaint.ts); React
// draws over it, and this is read before it does.
const drawnAtStart = document.querySelector("#root > [data-first-paint]") !== null;

/**
 * The app's routes (lib/route.ts): /trip/<tripId>, the trip page, and the
 * shared pages /trip/<tripId>/events, /trip/<tripId>/events/<showId> and
 * /trip/<tripId>/polls/<pollId>.
 * It draws the page frame around them. Only a load of the trip page
 * straight after the splash's button opens the trip; any other load goes
 * to the splash first (lib/splash.ts). The shared pages open
 * directly: they are the way in for a friend who has not joined.
 *
 * A trip page the splash prerendered (lib/shown.ts) is drawn out of sight
 * and spends the pass at the tap that shows it. A page that appears already
 * drawn, from the splash's snapshot or from that prerender, stands at once;
 * only later changes fade in (tokens.css, app-in).
 *
 * Inputs: none. The address bar is the input; the hosting rewrite sends every
 * /trip/** path here.
 * Output: the page frame at phone width. With no id (/trip/) the frame says
 * the link does not open a trip.
 * Examples (checked on the emulator):
 *   /trip/<id>, after the splash's button  → the trip page
 *   the same, prerendered by the splash    → the trip page, already drawn at the tap, with no fade
 *   a refresh, or /trip/<id> in a new tab  → the splash, /?t=<id>
 *   /trip/<id>/events in a new tab         → the shared events page, no splash
 *   /trip/<id>/polls/<pollId> in a new tab → that poll, no splash
 *   /trip/, or an id with other characters (/trip/a%2Fb)
 *               → "This link does not open a trip. Ask the organizer for the link."
 */
export function App() {
  const frame = useRef<HTMLElement>(null);

  // replace, not assign: Back from the splash must not land here and bounce again.
  useEffect(() => {
    if (splash) window.location.replace(splash);
    else void splashAtTap?.then((to) => to && window.location.replace(to));
  }, []);

  // A page that appears already drawn does not fade in from black (design exception 63): the first paint showed
  // the trip's top, or the splash prerendered the page. What changes after that still fades in.
  useLayoutEffect(() => {
    if (drawnAtStart) standStill(frame.current);
    if (prerendering()) void whenShown().then(() => standStill(frame.current));
  }, []);

  // Back from another site may restore this page from the browser's cache without loading it: send that to the splash too.
  useEffect(() => {
    if (!tripId) return;
    const restored = (event: PageTransitionEvent) => {
      // After a join from a poll this load shows that poll, at its own address, and stays there.
      if (event.persisted && readRoute(window.location.pathname)?.page === "trip") window.location.replace(`/?${new URLSearchParams({ t: tripId })}`);
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  if (splash) return null;

  return (
    <main className="frame" ref={frame}>
      {route?.page === "trip" ? (
        <TripPage tripId={route.tripId} />
      ) : route ? (
        <SharedPage route={route} />
      ) : (
        <Notice>This link does not open a trip. Ask the organizer for the link.</Notice>
      )}
    </main>
  );
}

/**
 * Ends the frame's fade-ins at once (tokens.css, app-in), so a page that is
 * already drawn appears whole rather than from black.
 * Inputs: frame — the page frame, or null before it is drawn.
 * Output: none.
 * Examples (checked in Chrome on the emulator): the tap on the splash with a fresh snapshot → the trip at full
 * strength in the first frame React draws; "I'm in" later → the home page still fades in
 */
function standStill(frame: HTMLElement | null): void {
  if (!frame || typeof frame.getAnimations !== "function") return;
  for (const animation of frame.getAnimations({ subtree: true }))
    if ((animation as CSSAnimation).animationName === "app-in") animation.finish();
}
