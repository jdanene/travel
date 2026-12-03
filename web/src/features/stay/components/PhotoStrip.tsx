import { useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "../../../components/Icon";

interface PhotoStripProps {
  /** The stay's pictures in order (stayPhotos); may be empty. */
  photos: string[];
  /** The area's scenery, shown when no picture loads (case 18). */
  fallback: string;
  /** The stay's name, for the strip's label. */
  name: string;
  /** What a tap on a picture does: the card opens the stay sheet. A swipe is not a tap. Absent in the sheet itself. */
  onOpen?: () => void;
}

/**
 * A stay's pictures that a friend steps through, as on Airbnb's own cards
 * (design exceptions 10 and 62), on the stay card and, large, in the stay
 * sheet: swipe it, use the arrows that show on a pointer's hover, or focus
 * it and press Left or Right. Dots under the picture say how many there
 * are and which one shows. It never moves by itself. On the card a tap on a
 * picture opens the stay sheet; the arrows only step.
 *
 * Inputs: the pictures, the scenery to fall back on, the stay's name, and
 * what a tap on a picture does, if anything.
 * Output: the strip. A picture that fails to load is skipped; with one
 * picture left the arrows and dots go, and with none the area's scenery
 * shows. The arrows are 44 px targets, out of the Tab order because the
 * strip itself takes the keys; a screen reader still finds them by name.
 * Examples (checked on the emulator at 390 px and 1650 px, 1 Dec 2026):
 *   six pictures → the first, six dots; a swipe or "Next photo" → the second, the second dot filled
 *   a tap on the card's picture → the stay sheet, its own strip on the first picture
 *   one of three fails to load → two dots
 *   a stay with photoUrl only (added before exception 62) → one picture, no arrows, no dots
 */
export function PhotoStrip({ photos, fallback, name, onOpen }: PhotoStripProps) {
  const track = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const shown = photos.filter((photo) => !failed.includes(photo));
  const pictures = shown.length > 0 ? shown : [fallback];
  const many = pictures.length > 1;
  const at = Math.min(index, pictures.length - 1);

  const step = (by: number) => {
    const strip = track.current;
    if (!strip) return;
    const next = Math.max(0, Math.min(pictures.length - 1, at + by));
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    strip.scrollTo({ left: next * strip.clientWidth, behavior: still ? "auto" : "smooth" });
    setIndex(next);
  };
  const keys = (event: KeyboardEvent) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    step(event.key === "ArrowRight" ? 1 : -1);
  };

  return (
    <div className="strip">
      <div
        ref={track}
        className={onOpen ? "strip-track opens" : "strip-track"}
        tabIndex={many ? 0 : undefined}
        role={many ? "group" : undefined}
        aria-roledescription={many ? "photos" : undefined}
        aria-label={many ? `${name}, photo ${at + 1} of ${pictures.length}` : undefined}
        onKeyDown={many ? keys : undefined}
        onScroll={(event) => {
          const strip = event.currentTarget;
          if (strip.clientWidth > 0) setIndex(Math.round(strip.scrollLeft / strip.clientWidth));
        }}
      >
        {pictures.map((photo) => (
          <img
            key={photo}
            className="photo"
            src={photo}
            alt=""
            loading="lazy"
            draggable={false}
            onClick={onOpen}
            onError={() => {
              if (photo !== fallback) setFailed((gone) => [...gone, photo]);
            }}
          />
        ))}
      </div>
      {many && (
        <>
          {at > 0 && (
            <button type="button" className="strip-go prev" tabIndex={-1} aria-label="Previous photo" onClick={() => step(-1)}>
              <Icon name="back" size={16} />
            </button>
          )}
          {at < pictures.length - 1 && (
            <button type="button" className="strip-go next" tabIndex={-1} aria-label="Next photo" onClick={() => step(1)}>
              <Icon name="chev" size={16} />
            </button>
          )}
          <span className="strip-dots" aria-hidden="true">
            {pictures.map((photo, place) => (
              <i key={photo} className={place === at ? "on" : undefined} />
            ))}
          </span>
        </>
      )}
    </div>
  );
}
