import { COVER, stampWords, titleWords } from "../components/flyerWords";
import type { TripDates } from "../components/TripDatesStamp";
import { hasJoined } from "../features/crew/lib/crew";
import { confirmedDates } from "../features/dates/lib/dates";
import { readTrip } from "../lib/tripCache";
import type { TripInfo } from "../types/trip";
import { readRoute } from "./lib/route";

/**
 * The page's first paint, drawn from the trip this device kept
 * (lib/tripCache.ts) before the app's code has run, so a load never shows
 * the charcoal shell while the network answers (design exceptions 63 and
 * 64; owner, 3 Dec 2026: "no lag at all"). index.html runs it inline, right
 * after #root, while the page is still being read; vite.config.ts builds it
 * from this file into the page (firstPaint()), after the splash
 * (app/splashScreen.ts), which may cover it.
 *
 * On the trip page it draws the trip's top into #root: the cover photo, the
 * title block and the Trip dates stamp, with the elements and classes
 * FlyerHead uses, in the home page's column (12/2) for a friend who has
 * joined and in the invitation's (12/1) for anyone else. On the shared pages
 * it draws their title block. The stamp keeps its place unseen, as the app's
 * first render does, so its opening still brings it down (exception 61);
 * under reduced motion the stylesheet shows it at rest. React draws over it
 * when it starts, and nothing moves. With no kept trip, #root keeps the
 * charcoal shell.
 *
 * Inputs: none. It reads the address and this device's localStorage.
 * Output: true when it drew; #root then holds <main class="frame"
 * data-first-paint>, which App.tsx reads.
 * Examples (checked in Chrome and on the iPhone simulator, on the emulator, at 390 px and 1650 px):
 *   the trip page, a friend who joined   → the short cover, "Bali · Koh Phangan", "(Indonesia, Thailand) · Feb 2027", the stamp's place
 *   the trip page, a new device          → the same over the tall invitation photo; from 900 px the photo on the left
 *                                          and the title on the right, where the invitation puts them
 *   /trip/<id>/polls/<pollId>, a second visit → the shared title block, then the poll when the app runs
 *   a device that never opened the trip  → false; the charcoal shell
 */
export function paintFirst(): boolean {
  const route = readRoute(window.location.pathname);
  const root = document.getElementById("root");
  if (!route || !root) return false;
  const kept = readTrip(route.tripId);
  const info = kept?.trip.info;
  if (!kept || !info) return false;
  const { trip, uid } = kept;
  const dates = confirmedDates(trip.dates);
  if (route.page !== "trip") {
    root.replaceChildren(frame(el("div", { class: "shared", "aria-busy": "true" }, el("header", { class: "shared-head" }, ...title(info, dates)))));
    return true;
  }
  const memberId = trip.crew?.devices?.[uid];
  const home = hasJoined(memberId ? trip.crew?.members?.[memberId] : undefined);
  const head = el("header", { class: "flyer" },
    el("div", { class: `flyer-hero ${home ? "short" : "tall"}`, style: `background-image: url(${COVER})` }),
    el("div", { class: "flyer-name" }, ...title(info, dates)),
  );
  root.replaceChildren(frame(home ? el("div", { class: "split", "aria-busy": "true" }, head, el("div", { class: "modules" })) : el("div", { class: "invite", "aria-busy": "true" }, head)));
  return true;
}

/**
 * The page frame around a first paint. It is a picture of the page for a
 * moment, so screen readers skip it, and the aria-busy inside keeps the
 * app's fade-in off it (tokens.css).
 */
function frame(layout: HTMLElement): HTMLElement {
  return el("main", { class: "frame", "data-first-paint": "", "aria-hidden": "true" }, layout);
}

/** The title block as FlyerTitle draws it: the h1, then the stamp's place, unseen, once the dates are confirmed. */
function title(info: TripInfo, dates: TripDates | null): HTMLElement[] {
  const words = titleWords(info);
  const h1 = el("h1", { class: "flyer-title" },
    el("span", { class: "flyer-trip" }, words.name),
    el("span", { class: "flyer-where" }, el("span", {}, words.countries), el("span", { class: "flyer-dot" }, " · "), el("span", {}, words.months)),
  );
  if (!dates) return [h1];
  const stamp = stampWords(dates);
  return [
    h1,
    el("span", { class: "tds-stage" },
      el("span", { class: "tds-slot", "data-play": "pending" },
        el("span", { class: "tds-motion" },
          el("button", { type: "button", class: "tds-mark", tabindex: "-1" },
            el("span", { class: "tds-ink" },
              el("span", { class: "tds-face" }, el("span", { class: "tds-range" }, stamp.range), el("span", { class: "tds-length" }, stamp.length)),
            ),
          ),
        ),
      ),
    ),
  ];
}

/** One element with its attributes and children; text children are set as text, never as markup. */
function el(tag: string, attributes: Record<string, string>, ...children: Array<Node | string>): HTMLElement {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}
