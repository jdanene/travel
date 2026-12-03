import { nights, seasonLine, stayLength, weekdayRange } from "../lib/format";
import type { TripInfo } from "../types/trip";
import type { TripDates } from "./TripDatesStamp";

/**
 * The words and the cover of the flyer's head, in one place: FlyerHead
 * draws them with React, and the page's first paint (app/firstPaint.ts)
 * draws the same words from the trip the device kept before React runs, so the
 * two never disagree. It imports no React, so the first paint stays small.
 */

/** The cover photo of design 12, from the project's media bucket; it stays under the collage, so the box is never blank. */
export const COVER = "https://travel-ca8f9-media.s3.us-east-2.amazonaws.com/public/site/bali-cliff.jpg";

/** The countries under the trip's name, as on the hype page; the trip file does not hold them. */
const COUNTRIES = { shown: "(Indonesia, Thailand)", spoken: "Indonesia and Thailand" };

/**
 * The title block's words: the trip's name, the countries and the months,
 * and the one sentence screen readers hear for all three.
 * Inputs: info — the trip's info.
 * Output: { name, countries, months, spoken }.
 * Examples (checked on screen):
 *   "Bali · Koh Phangan", anchored 1 Feb 2027 → "Bali · Koh Phangan", "(Indonesia, Thailand)", "Feb 2027",
 *     spoken "Bali and Koh Phangan, Indonesia and Thailand, February 2027"
 */
export function titleWords(info: TripInfo): { name: string; countries: string; months: string; spoken: string } {
  return {
    name: info.name,
    countries: COUNTRIES.shown,
    months: seasonLine(info.anchor.date, info.anchor.date, "short"),
    spoken: `${info.name.split(" · ").join(" and ")}, ${COUNTRIES.spoken}, ${seasonLine(info.anchor.date, info.anchor.date, "long")}`,
  };
}

/**
 * The Trip dates stamp's two lines (design exception 61): the range with
 * weekdays, and the nights and weeks.
 * Inputs: dates — the confirmed range.
 * Output: { range, length }.
 * Examples (checked on screen): 15 Feb – 15 Mar 2027 → "Mon 15 Feb – Mon 15 Mar", "28 nights · 4 weeks"
 */
export function stampWords(dates: TripDates): { range: string; length: string } {
  return { range: weekdayRange(dates.from, dates.to), length: stayLength(nights(dates.from, dates.to)) };
}
