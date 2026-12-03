import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";
import { buzz } from "../lib/buzz";
import "./CityFold.css";

/** How long a row takes to open or close, as in CityFold.css; the same as the home page's modules. */
export const FOLD_MS = 220;

interface CityFoldProps {
  /** The fold's element id, unique on the page: "city-bali" for an Events city, "bucket-<stay id>" for a Stay bucket. */
  id: string;
  /** What the row says before its chevron: an Events city's name and count, or a Stay bucket's photo, city, dates and count. */
  head: ReactNode;
  open: boolean;
  onToggle: () => void;
  /** A class for the row's box beside "city": "bf" for a Stay bucket, whose row is laid out as a grid (Stay.css). */
  className?: string;
  /** The row's heading level: h4 under an Events country, h3 for a Stay bucket. Default h4. */
  heading?: "h3" | "h4";
  /** Draws what the row holds; called only while it shows. */
  children: () => ReactNode;
}

/**
 * One row that folds open under itself: an Events city with its venues
 * (owner, 1 Dec 2026: "expand or collapse", "tactile and dynamic just like
 * the buttons"), or a Stay bucket with its stay cards (design exception
 * 65). The row is a soft grey button that gives way under the finger,
 * buzzes as the reply circles do, and turns its chevron. What it holds
 * eases open and shut under it as the home page's modules do, and is
 * drawn only while it shows. A row that is open when the list is drawn
 * (after the Map, or "Back") is open at once. With prefers-reduced-motion
 * nothing moves.
 *
 * Inputs: the fold's id, what the row says, its state, what a tap does, an
 * optional class and heading level, and what it holds.
 * Output: the button, as a heading, and the fold.
 * Examples (checked on the emulator at 390 px and 1650 px):
 *   Events: Bali, 9 events, closed → "Bali", "9 events", a chevron to the right
 *   a tap                          → it eases open with the chevron down; a second tap, even halfway, eases it shut
 *   Stay: the Bali bucket          → its photo, "Bali", "Mon 15 – Mon 22 Feb · 7 nights", "2 stays", a chevron
 */
export function CityFold({ id, head, open, onToggle, className, heading: Heading = "h4", children }: CityFoldProps) {
  // Drawn from the tap that opens it until it has closed; `shown` follows one frame later, so the browser draws it shut first.
  const [drawn, setDrawn] = useState(open);
  const [shown, setShown] = useState(open);
  const fold = useRef<HTMLDivElement>(null);
  if (open && !drawn) setDrawn(true);

  useEffect(() => {
    if (open) {
      void fold.current?.offsetHeight; // Draw the fold shut once, so the switch to open eases.
      setShown(true);
      return;
    }
    setShown(false);
    // A timer, since transitionend never comes in a hidden tab.
    const closed = window.setTimeout(() => setDrawn(false), FOLD_MS + 40);
    return () => window.clearTimeout(closed);
  }, [open]);

  return (
    <div className={`city${className ? ` ${className}` : ""}${shown ? " shown" : ""}`}>
      <Heading>
        <button
          type="button"
          className="city-head"
          aria-expanded={open}
          aria-controls={drawn ? id : undefined}
          onClick={() => {
            buzz();
            onToggle();
          }}
        >
          {head}
          <Icon name="chev" size={18} />
        </button>
      </Heading>
      {drawn && (
        <div ref={fold} className="city-fold" id={id}>
          <div className="city-fold-in">
            <div className="city-body">{children()}</div>
          </div>
        </div>
      )}
    </div>
  );
}
