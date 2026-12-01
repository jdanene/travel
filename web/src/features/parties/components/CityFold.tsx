import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "../../../components/Icon";
import { buzz } from "../../../lib/buzz";
import type { DestinationId } from "../../../types/trip";

/** How long a city takes to open or close, as in Parties.css; the same as the home page's modules. */
export const FOLD_MS = 220;

interface CityFoldProps {
  city: DestinationId;
  name: string;
  /** How many events the filters leave this city. */
  count: number;
  open: boolean;
  onToggle: () => void;
  /** Draws the city's venues; called only while they show. */
  children: () => ReactNode;
}

/**
 * One city of the Events list: a button that opens and closes it, and its
 * venues (owner, 1 Dec 2026: "expand or collapse", "tactile and dynamic
 * just like the buttons"). The button has the app's black outline, gives
 * way under the finger and buzzes as the reply circles do, and turns its
 * chevron. The venues ease open and shut under it as the home page's
 * modules do, and are drawn only while they show. A city that is open when
 * the list is drawn (after the Map, or "Back") is open at once. With
 * prefers-reduced-motion nothing moves.
 *
 * Inputs: the city's id, name, count and state, what a tap does, and its venues.
 * Output: the button, as a heading, and the fold.
 * Examples (checked on the emulator at 390 px and 1650 px):
 *   Bali, 9 events, closed → "Bali", "9 events", a chevron to the right
 *   a tap                  → it eases open with the chevron down; a second tap, even halfway, eases it shut
 *   one event              → "1 event"
 */
export function CityFold({ city, name, count, open, onToggle, children }: CityFoldProps) {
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
    <div className={`city${shown ? " shown" : ""}`}>
      <h4>
        <button
          type="button"
          className="city-head"
          aria-expanded={open}
          aria-controls={drawn ? `city-${city}` : undefined}
          onClick={() => {
            buzz();
            onToggle();
          }}
        >
          <span className="city-name">{name}</span>
          <span className="sub">{count === 1 ? "1 event" : `${count} events`}</span>
          <Icon name="chev" size={18} />
        </button>
      </h4>
      {drawn && (
        <div ref={fold} className="city-fold" id={`city-${city}`}>
          <div className="city-fold-in">
            <div className="city-body">{children()}</div>
          </div>
        </div>
      )}
    </div>
  );
}
