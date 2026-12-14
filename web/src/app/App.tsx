import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Notice } from "../components/Notice";
import { read } from "../lib/db";
import * as paths from "../lib/paths";
import { onShown } from "../lib/shown";
import { readRoute, readShortCode } from "./lib/route";
import { SharedPage } from "./SharedPage";
import { TripPage } from "./TripPage";

const route = readRoute(window.location.pathname);
const shortCode = route ? null : readShortCode(window.location.pathname);
// The page's first paint already showed the trip's top, drawn from the copy this device kept (firstPaint.ts); React
// draws over it, and this is read before it does.
const drawnAtStart = document.querySelector("#root > [data-first-paint]") !== null;

/**
 * The app's routes (lib/route.ts): /trip/<tripId>, the trip page, the
 * shared pages /trip/<tripId>/events, /trip/<tripId>/events/<showId> and
 * /trip/<tripId>/polls/<pollId>, and /t/<code>, a trip's short link from texts.
 * It draws the page frame around them. The trip page opens under the
 * splash, which plays over it until its button (splashScreen.ts, inlined
 * in index.html, design exception 64); the shared pages open directly:
 * they are the way in for a friend who has not joined.
 *
 * A page that appears already drawn, from the kept copy's first paint or
 * from under the splash, stands at once; only later changes fade in
 * (tokens.css, app-in).
 *
 * Inputs: none. The address bar is the input; the hosting rewrite sends every
 * /trip/** path here.
 * Output: the page frame at phone width. With no id (/trip/) the frame says
 * the link does not open a trip.
 * Examples (checked on the emulator and the iPhone simulator):
 *   /trip/<id>, from the crew link, a refresh or a new tab → the splash over the trip; its button shows the drawn trip
 *   /trip/<id>/events in a new tab         → the shared events page, no splash
 *   /trip/<id>/polls/<pollId> in a new tab → that poll, no splash
 *   /trip/, or an id with other characters (/trip/a%2Fb)
 *               → "This link does not open a trip. Ask the organizer for the link."
 */
export function App() {
  const frame = useRef<HTMLElement>(null);

  // A page that appears already drawn does not fade in from black (design exceptions 63 and 64): the first paint
  // showed the trip's top, or the splash lifts off a page drawn under it. What changes after that still fades in.
  useLayoutEffect(() => {
    if (drawnAtStart) standStill(frame.current);
    return onShown(() => standStill(frame.current));
  }, []);

  return (
    <main className="frame" ref={frame}>
      {route?.page === "trip" ? (
        <TripPage tripId={route.tripId} />
      ) : route ? (
        <SharedPage route={route} />
      ) : shortCode ? (
        <ShortLink code={shortCode} />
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
 * Examples (checked in Chrome on the emulator): a second visit → the trip at full strength in the first frame React
 * draws; the splash's button → the trip at full strength as the splash fades; "I'm in" later → the home page still fades in
 */
function standStill(frame: HTMLElement | null): void {
  if (!frame || typeof frame.getAnimations !== "function") return;
  for (const animation of frame.getAnimations({ subtree: true }))
    if ((animation as CSSAnimation).animationName === "app-in") animation.finish();
}

/**
 * Opens a trip from its short link (/t/<code>, the link in the first text a
 * number gets): it reads links/<code> and goes to /trip/<id> in place of
 * this address, a fresh load, so the splash and the kept copy play exactly
 * as for the trip link. An unknown code, or a failed read, says what any
 * link that opens nothing says.
 * Inputs: code. Output: nothing while reading, then the notice if it opens nothing.
 * Examples (checked on the emulator): /t/<a kept code> → /trip/<id> with the splash; /t/zzzzz → "This link does not open a trip. …"
 */
function ShortLink({ code }: { code: string }) {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    void read<string>(paths.shortLink(code)).then((result) => {
      if (result.ok && typeof result.value === "string" && /^[A-Za-z0-9_-]+$/.test(result.value)) window.location.replace(`/trip/${result.value}`);
      else setMissing(true);
    });
  }, [code]);
  return missing ? <Notice>This link does not open a trip. Ask the organizer for the link.</Notice> : null;
}
