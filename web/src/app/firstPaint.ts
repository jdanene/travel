import { COVER, stampWords, titleWords } from "../components/flyerWords";
import type { TripDates } from "../components/TripDatesStamp";
import { hasJoined } from "../features/crew/lib/crew";
import { confirmedDates } from "../features/dates/lib/dates";
import { prerendering } from "../lib/shown";
import { readSnapshot } from "../lib/snapshot";
import type { TripInfo } from "../types/trip";
import { readRoute } from "./lib/route";
import { passIsFresh, splashKey } from "./lib/splash";

/**
 * The page's first paint after the splash's "OPEN THE TRIP" (design
 * exception 63; owner, 2 Dec 2026: "there a time when its dark. Are we
 * waiting for something?"). index.html runs it inline, right after #root,
 * while the page is still being read, so it draws before the app's code has
 * run; vite.config.ts builds it from this file into the page (firstPaint()).
 *
 * When this tab holds a fresh snapshot of this trip (lib/snapshot.ts, the
 * same check the app makes) and this load is the tap's (the splash's pass is
 * there, unspent) or the splash's prerender (lib/shown.ts), it draws the
 * trip's top into #root: the cover photo, the title block and the Trip dates
 * stamp, with the elements and classes FlyerHead uses, in the home page's
 * column (12/2) for a friend who has joined and in the invitation's (12/1)
 * for anyone else. The stamp keeps its place unseen, as the app's first
 * render does, so its opening still brings it down (exception 61); under
 * reduced motion the stylesheet shows it at rest. React draws over it when
 * it starts, and nothing moves. Otherwise #root keeps the charcoal shell.
 * It reads the pass and never spends it: the app does (lib/splash.ts).
 *
 * Inputs: none. It reads the address, this tab's sessionStorage, and whether
 * Chrome is prerendering the page.
 * Output: true when it drew the trip; #root then holds
 * <main class="frame" data-first-paint>, which App.tsx reads.
 * Examples (checked in Chrome on the emulator, at 390 px and 1650 px):
 *   the tap, a friend who joined   → the short cover, "Bali · Koh Phangan", "(Indonesia, Thailand) · Feb 2027", the stamp's place
 *   the tap, a new device          → the same over the tall invitation photo; from 900 px the photo on the left
 *                                    and the title on the right, where the invitation puts them
 *   a refresh, a new tab, or a snapshot 6 minutes old → false; the charcoal shell
 *   /trip/<id>/polls/<pollId>      → false
 */
export function paintFirst(): boolean {
  const route = readRoute(window.location.pathname);
  const root = document.getElementById("root");
  if (route?.page !== "trip" || !root) return false;
  const snapshot = readSnapshot(route.tripId);
  const info = snapshot?.trip.info;
  if (!snapshot || !info || !(prerendering() || passWaiting(route.tripId))) return false;
  const { trip, uid } = snapshot;
  const memberId = trip.crew?.devices?.[uid];
  const home = hasJoined(memberId ? trip.crew?.members?.[memberId] : undefined);
  root.replaceChildren(page(info, confirmedDates(trip.dates), home));
  return true;
}

/** Whether the splash's pass for this trip is in this tab and fresh, read without spending it. */
function passWaiting(tripId: string): boolean {
  try {
    return passIsFresh(window.sessionStorage.getItem(splashKey(tripId)), Date.now());
  } catch {
    return false;
  }
}

/**
 * The trip's top as FlyerHead, FlyerTitle and TripDatesStamp draw it, inside
 * the home page's or the invitation's layout. It is a picture of the page
 * for a moment, so screen readers skip it, and aria-busy keeps the app's
 * fade-in off it (tokens.css).
 */
function page(info: TripInfo, dates: TripDates | null, home: boolean): HTMLElement {
  const words = titleWords(info);
  const name = el("div", { class: "flyer-name" },
    el("h1", { class: "flyer-title" },
      el("span", { class: "flyer-trip" }, words.name),
      el("span", { class: "flyer-where" }, el("span", {}, words.countries), el("span", { class: "flyer-dot" }, " · "), el("span", {}, words.months)),
    ),
  );
  if (dates) {
    const stamp = stampWords(dates);
    name.append(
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
    );
  }
  const head = el("header", { class: "flyer" }, el("div", { class: `flyer-hero ${home ? "short" : "tall"}`, style: `background-image: url(${COVER})` }), name);
  const layout = home ? el("div", { class: "split", "aria-busy": "true" }, head, el("div", { class: "modules" })) : el("div", { class: "invite", "aria-busy": "true" }, head);
  return el("main", { class: "frame", "data-first-paint": "", "aria-hidden": "true" }, layout);
}

/** One element with its attributes and children; text children are set as text, never as markup. */
function el(tag: string, attributes: Record<string, string>, ...children: Array<Node | string>): HTMLElement {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}
