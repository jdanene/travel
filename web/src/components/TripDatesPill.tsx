import { Fragment, useEffect, useId, useState, type CSSProperties, type MouseEvent } from "react";
import { buzz } from "../lib/buzz";
import { nights, stayLength, weekdayRange } from "../lib/format";
import { burst, middleOf, useFirstSight } from "./confetti";
import "./TripDatesPill.css";

/** When the entrance's bounce lands, in ms after the pill is drawn (the demo's timing): the bounce runs from 1200 ms. */
const ENTRANCE_MS = 1450;

/** Whether this visit has drawn the pill already: the entrance plays once per opening of the page. */
let enteredThisVisit = false;

/** The confirmed dates as the flyer shows them; the caller reads them from the trip. */
export interface TripDates {
  from: string;
  to: string;
  /** The key that remembers this confirm's first sight on this device (seenKey() in confetti.ts). */
  seenKey: string;
}

/**
 * The trip's confirmed dates, as a pill under the trip's title (design
 * exception 61, option 4): the dates in bold, then the nights and weeks in
 * the muted light colour. It celebrates and does nothing else: the first
 * time it is on screen on a device after a confirm, confetti pops from it;
 * every tap pops confetti from under the finger with the 12 ms buzz while
 * the pill gives way and springs back. Under reduced motion there is no
 * confetti and no press. It moves once, as the owner picked from the
 * motion demos (option 4, "When the person first opens the app", then
 * "remove the wobble and only have it do the shoftsheen on open"): the
 * first time a visit draws it, the date's pieces flip in one by one, like
 * a departures board, the pill bounces once, the first-sight confetti
 * pops as the bounce lands, one soft light passes across it, and it stays
 * still. Screen readers hear the whole range at once, whatever moves.
 * Under reduced motion nothing moves. The home page, the invitation and
 * the shared pages all draw it the same way.
 *
 * Inputs: dates — the confirmed range and its first-sight key.
 * Output: one button, heard as "Trip dates, Mon 15 Feb to Mon 15 Mar",
 * described by its length. A long range wraps, the length on its own line.
 * Examples (build and tests only, not yet checked on screen):
 *   15 Feb – 15 Mar 2027      → "Mon 15 Feb – Mon 15 Mar · 28 nights · 4 weeks"
 *   28 Dec 2026 – 3 Jan 2027  → "Mon 28 Dec 2026 – Sun 3 Jan 2027", then "· 6 nights · 1 week" under it at 390 px
 *   a tap                     → a buzz, confetti from the finger, nothing saved
 *   the page opens            → "Mon", "15", "Feb", "–", "Mon", "15", "Mar" flip in 120 ms apart, a bounce, confetti on first sight, one light, then still
 *   a module opens, or the invitation turns into the home page → it stays still
 */
export function TripDatesPill({ dates }: { dates: TripDates }) {
  const lengthId = useId();
  // Read once per drawing: StrictMode's second mount must not take the entrance away.
  const [entrance] = useState(() => (enteredThisVisit ? null : { lands: performance.now() + ENTRANCE_MS }));
  useEffect(() => void (enteredThisVisit = true), []);
  const seen = useFirstSight<HTMLButtonElement>(dates.seenKey, entrance?.lands ?? 0);
  const range = weekdayRange(dates.from, dates.to);

  // A click with no pointer behind it (detail 0) is a key or a screen reader: the confetti pops from the pill.
  const cheer = (event: MouseEvent<HTMLButtonElement>) => {
    buzz();
    burst(event.detail === 0 ? middleOf(event.currentTarget) : { x: event.clientX, y: event.clientY });
  };

  return (
    // The wrapper bounces, so its transform never fights the button's press.
    <span className="tdp-motion" data-entrance={entrance ? "" : undefined}>
      <button ref={seen} type="button" className="trip-dates-pill" aria-label={`Trip dates, ${range.replace(" – ", " to ")}`} aria-describedby={lengthId} onClick={cheer}>
        {/* The pieces flip in one by one; the button's name gives the whole range at once. */}
        <span className="tdp-range">
          {range.split(" ").map((piece, k) => (
            <Fragment key={k}>
              {k > 0 && " "}
              <span className="tdp-piece" style={{ "--k": k } as CSSProperties}>
                {piece}
              </span>
            </Fragment>
          ))}
        </span>
        <span className="tdp-length" id={lengthId}>{`· ${stayLength(nights(dates.from, dates.to))}`}</span>
      </button>
    </span>
  );
}
