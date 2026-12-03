import { eventShown, pickFilter, tagChips, tripTags } from "../../features/parties/lib/tags";
import { placedStays, stayBuckets } from "../../features/stay/lib/buckets";
import { dayRange } from "../../lib/format";
import type { MemberId, Trip } from "../../types/trip";

export type ModuleId = "dates" | "stay" | "parties" | "links" | "map";

export interface Module {
  id: ModuleId;
  /** The name on the button, which says the module's state where it has one. */
  name: string;
  /**
   * Shown in the flyer instead of the module column: the confirmed dates, as the pill under the title (exception 61).
   * The column draws the module only while it is open, from the organizer's "Change the dates".
   */
  inFlyer: boolean;
  /** The state on the right of the closed button: one line, or one per confirmed stay. */
  lines: string[];
}

/** "1 option", "7 options". */
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Says whether the dates are settled: a confirmed date option that still
 * exists.
 *
 * Inputs: trip — the whole trip, or any half of it.
 * Output: true when dates/confirmed names an option that is in dates/options.
 * Examples: see modules() below.
 */
export function datesSettled(trip: Trip): boolean {
  const optionId = trip.dates?.confirmed?.optionId;
  return optionId !== undefined && trip.dates?.options?.[optionId] !== undefined;
}

/**
 * Says whether the trip is all set: the dates are confirmed, at least one
 * place was added, and every bucket of city and nights in Stay has a stay
 * locked in (design exception 65; a confirm from before it counts as a
 * lock). The home page then shows "All set" under the title; nothing else
 * changes. Events never count: a friend in for no show is still all set.
 *
 * Inputs: trip — the whole trip.
 * Output: true or false.
 * Examples (tests in modules.test.ts):
 *   dates confirmed; Bali 15–22 Feb with a lock, Koh Phangan with an older confirm → true
 *   the same, and a Phuket stay with no dates and no lock                          → false
 *   with no place added yet → false, so Stay still asks for one
 */
export function allSet(trip: Trip): boolean {
  if (!datesSettled(trip)) return false;
  const destinations = Object.entries(trip.info?.destinations ?? {}).map(([id, place]) => ({ id, name: place.name }));
  const buckets = stayBuckets(placedStays(trip.stay, destinations));
  return buckets.length > 0 && buckets.every((bucket) => bucket.locked);
}

/**
 * The module buttons of the home page, in their fixed order (Dates, Stay,
 * Events, Links, Map), each with its name and the state line on its right
 * (plan section 3). The order means nothing; every module shows from the
 * start. Dates is "Potential dates" while the crew votes (exception 46); once
 * its dates are confirmed they show under the trip's title, and the column
 * has no Dates button (exception 61).
 *
 * Inputs: trip — the whole trip; a missing branch counts as empty (case 9).
 * memberId — this device's member, or null before a reply.
 * Output: the modules to show. A settled module's line is its result:
 * the dates alone, "13–23 Feb", or "Cliffside villa · confirmed" (one line per
 * destination with a confirmed stay). Events reads "15 events · I'm in",
 * counting what the list shows by default: the events tagged Big nights
 * and every friend's event (all events when nothing carries Big nights).
 * Examples (each is a test in modules.test.ts):
 *   dates open                → "Potential dates" "Tap to answer", Stay, Events, Links, Map
 *   dates confirmed           → Dates in the flyer, "Trip dates", "13–23 Feb"; Stay "1 place · heart one", …
 *   confirmed option removed  → "Potential dates" again, as datesSettled() says
 *   every bucket locked in    → allSet() is true (its own tests)
 *   one event listed          → Events "1 event · I'm in"
 */
export function modules(trip: Trip, memberId: MemberId | null): Module[] {
  // Owner, 26 Nov 2026: "rename dates potential dates"; 1 Dec 2026: once confirmed it "turns From Pontentila dates to something else".
  // 1 Dec 2026, once confirmed: "it doesnt need to be hidden either".
  const settled = datesSettled(trip);
  const shown: Module[] = [{ id: "dates", name: settled ? "Trip dates" : "Potential dates", inFlyer: settled, lines: [datesLine(trip, memberId)] }];
  // Stay shows from the start, like every other module (owner, 24 Nov 2026).
  shown.push({ id: "stay", name: "Stay", inFlyer: false, lines: stayLines(trip) });
  shown.push({ id: "parties", name: "Events", inFlyer: false, lines: [eventsLine(trip)] });
  const links = Object.keys(trip.links?.items ?? {}).length;
  shown.push({ id: "links", name: "Links", inFlyer: false, lines: [links ? count(links, "link") : "TikToks & Instas"] });
  shown.push({ id: "map", name: "Map", inFlyer: false, lines: [] });
  return shown;
}

function eventsLine(trip: Trip): string {
  const tags = tripTags(trip);
  const filter = pickFilter(null, tagChips(tags));
  const total = Object.entries(trip.parties?.shows ?? {}).filter(([id, show]) => eventShown(filter, id, show, tags)).length;
  return total ? `${count(total, "event")} · I'm in` : "Nothing announced yet.";
}

function datesLine(trip: Trip, memberId: MemberId | null): string {
  const options = trip.dates?.options ?? {};
  if (datesSettled(trip)) {
    const chosen = options[trip.dates!.confirmed!.optionId];
    // Owner, 1 Dec 2026: "we don't need confirmed either"; the name "Trip dates" says it.
    return dayRange(chosen.from, chosen.to);
  }
  const ids = Object.keys(options);
  if (ids.length === 0) return "No dates to vote on yet.";
  const answers = trip.dates?.answers ?? {};
  const answeredAll = memberId !== null && ids.every((id) => answers[id]?.[memberId] !== undefined);
  return answeredAll ? "Answered" : "Tap to answer";
}

function stayLines(trip: Trip): string[] {
  const total = Object.keys(trip.stay?.options ?? {}).length;
  return [total ? `${count(total, "place")} · heart one` : "No places yet."];
}
