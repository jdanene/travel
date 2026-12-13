import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Avatars, type Person } from "../../../components/Avatars";
import { ConfirmAsk } from "../../../components/ConfirmAsk";
import { Icon } from "../../../components/Icon";
import { Sheet } from "../../../components/Sheet";
import { idFromName } from "../../../lib/ids";
import { initials } from "../../../lib/initials";
import type { StayOption } from "../../../types/trip";
import { priceParts, ratingParts, reviewsPage, roomLine, stayPhotos, stayWhen } from "../lib/stay";
import { PhotoStrip } from "./PhotoStrip";
import { LockedIn } from "./StayCard";
import { scenery } from "./scenery";

interface StaySheetProps {
  /** The stay to show; undefined keeps the sheet closed. */
  option: StayOption | undefined;
  /** The stay's city as the Stay list heads it ("Bali"), for "Kuta, Bali". */
  city: string;
  /** The name of the friend who added it. */
  addedBy: string;
  hearted: Person[];
  you: string;
  onHeart: (on: boolean) => void;
  onClose: () => void;
  /** True when an organizer locked this stay in (design exception 65). */
  locked: boolean;
  /** For an organizer only: locks the stay in for its bucket ("Lock in"), or undoes it ("Change"). */
  lock?: { on: () => void; off: () => void };
  /** For the stay's adder or an organizer only: removes the stay for everyone, once they say so (design exception 69). */
  onRemove?: () => void;
  /** A refused or failed write, shown at the foot of the sheet, where the organizer looks after "Lock in" or "Remove". */
  notice?: ReactNode;
}

/**
 * The stay sheet: one stay large enough to judge, its photos first
 * (design exception 62; owner, 1 Dec 2026: "it should atleast move to a
 * modal to highlight it (especially on mobile were it takes up most
 * screen) so we can see the pics"). It is the shared Sheet with its title
 * hidden, as the event sheet is: a bottom sheet over most of a phone's
 * screen that scrolls inside, a centred dialog about 720 px wide from
 * 900 px; a tap outside or Escape closes it. From 900 px the whole sheet
 * fits the window with both buttons in view: the photo gives up height
 * first, down to 13rem, as the event card does (exception 41); only a
 * shorter window scrolls. A phone keeps the photo at 4:3.
 *
 * Top to bottom, in groups set apart by space: the photos, full width at
 * 4:3 (PhotoStrip: swipe, arrows, dots, Left and Right); the name, large,
 * with "Kuta, Bali"; the price, what each guest pays large and bold, then
 * "$2,140 total · $306 a night · for 5 guests" muted; the nights, then
 * the room ("5 guests · 4 bedrooms · 4 beds · 3 baths"); the rating, where
 * the number of reviews opens the listing's reviews in a new tab
 * (reviewsPage); "Added by DO" with the faces of who hearted it; then the
 * two actions: the heart, "Heart it" or "Hearted" with the count, and
 * "Open listing", the main button. Under them, once a stay is locked in,
 * everyone reads "Locked in" with the padlock; an organizer reads "Change"
 * beside it, which undoes the lock, and on a stay that is not locked has
 * "Lock in", which locks it in for its bucket of city and nights (design
 * exception 65). Last, for the friend who added it and for an organizer,
 * the quiet "Remove": a tap asks "Remove for everyone?" with "Remove" and
 * "Keep" in its place (ConfirmAsk, as the Feed's delete asks). On a stay
 * locked in, "Remove" is off with one line that says why: an organizer
 * reads "Change the lock first.", the adder "An organizer can change the
 * lock." (design exception 69). A second tap within 600 ms of the first is
 * ignored, so a double tap on "Lock in" never lands on the "Change" that
 * replaces it, nor a double tap on "Remove" on the "Remove" that asks.
 *
 * Inputs: the stay (or none), its city, who added it, who hearted it, this
 * member, what a heart tap and closing do, the lock and its control, and
 * what removing does (absent for a friend who may not remove it).
 * Output: the sheet. A part with no data is left out, and a group left
 * empty goes; one photo shows no arrows or dots, and no photo shows the
 * area's scenery, as on the card.
 * Examples (checked on the emulator at 390 px and 1650 px, 1 Dec 2026):
 *   the owner's Kuta room → six photos with dots, "Luxury 4BR Tropical Oasis Huge Pool walk to Beach", "Kuta, Bali",
 *     "$428 each", "$2,140 total · $306 a night · for 5 guests", "15–22 Feb · 7 nights",
 *     "5 guests · 4 bedrooms · 4 beds · 3 baths", "★ 4.88 · 26 reviews", "Added by DO", "Heart it 1"/"Hearted 1", "Open listing"
 *   swipe the photos → the next photo, its dot filled; Escape or a tap outside → closed
 *   at 1650 x 1000 → photo 656 x 413, both buttons in view, no scroll; at 1650 x 800 → photo 656 x 237, still no scroll
 *   a stay with no price, no rating and one photo → the photo alone, the name, the nights and room, "Added by …", the actions
 *   the organizer, Haad Rin not locked → "Lock in" under the actions; a tap → "Locked in" and "Change" (3 Dec 2026)
 *   a friend, Haad Rin locked          → "Locked in", no control
 *   KA, on the stay KA added → "Remove"; a tap → "Remove for everyone?" "Remove" "Keep"; "Keep" → "Remove" again (9 Dec 2026)
 *   the organizer, Haad Rin locked → "Change"; "Remove" off, "Locked in stays can't be removed. Change the lock first."
 *   a friend on a stay another friend added → no "Remove"
 */
export function StaySheet({ option, city, addedBy, hearted, you, onHeart, onClose, locked, lock, onRemove, notice }: StaySheetProps) {
  return (
    <Sheet open={option !== undefined} title={option?.name ?? ""} titleHidden onClose={onClose}>
      {option && (
        <StayDetail option={option} city={city} addedBy={addedBy} hearted={hearted} you={you} onHeart={onHeart} locked={locked} lock={lock} onRemove={onRemove} notice={notice} />
      )}
    </Sheet>
  );
}

function StayDetail({ option, city, addedBy, hearted, you, onHeart, locked, lock, onRemove, notice }: Omit<StaySheetProps, "onClose" | "option"> & { option: StayOption }) {
  // The last tap on "Lock in", "Change" or "Remove": a second tap within 600 ms is the same tap, so it never undoes the first.
  const lastTap = useRef(0);
  const once = (act: () => void) => () => {
    const now = Date.now();
    if (now - lastTap.current < 600) return;
    lastTap.current = now;
    act();
  };
  const on = hearted.some((person) => person.id === you);
  const where = [...new Set([option.area, city].filter(Boolean))].join(", ");
  const price = priceParts(option);
  const priceMore = price && [price.each ? price.total : null, price.night, option.guests ? `for ${option.guests} ${option.guests === 1 ? "guest" : "guests"}` : null].filter(Boolean).join(" · ");
  const when = stayWhen(option);
  const room = roomLine(option);
  const { stars, reviews } = ratingParts(option);
  const reviewsAt = reviewsPage(option.url);
  return (
    <div className="stay-detail">
      <PhotoStrip photos={stayPhotos(option)} fallback={scenery(idFromName(option.area), option.destination ?? "")} name={option.name} />
      <div className="stay-group">
        <p className="stay-name">{option.name}</p>
        {where && <p className="sub">{where}</p>}
      </div>
      {price && (
        <div className="stay-group">
          <p className="stay-figure">{price.each ?? price.total}</p>
          {priceMore && <p className="sub">{priceMore}</p>}
        </div>
      )}
      {(when || room) && (
        <div className="stay-group stay-facts">
          {when && <p>{when}</p>}
          {room && <p>{room}</p>}
        </div>
      )}
      {(stars || reviews) && (
        <div className="stay-group stay-facts">
          <p>
            {stars}
            {stars && reviews && " · "}
            {reviews && reviewsAt ? (
              <a className="stay-reviews" href={reviewsAt} target="_blank" rel="noopener noreferrer">
                {reviews}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : (
              reviews
            )}
          </p>
        </div>
      )}
      <div className="stay-group stay-by">
        <p className="sub">Added by {initials(addedBy)}</p>
        <Avatars people={hearted} you={you} />
      </div>
      <div className="stay-acts">
        <button type="button" className="btn sec stay-heart" aria-pressed={on} onClick={() => onHeart(!on)}>
          <Icon name="heart" />
          {on ? "Hearted" : "Heart it"}
          <span className="stay-heart-count">{hearted.length}</span>
        </button>
        <a className="btn" href={option.url} target="_blank" rel="noopener noreferrer">
          Open listing
          <Icon name="out" size={18} />
        </a>
      </div>
      {locked ? (
        <div className="stay-lock">
          <LockedIn className="stay-locked" />
          {lock && (
            <button type="button" className="stay-change" onClick={once(lock.off)}>
              Change
            </button>
          )}
        </div>
      ) : (
        lock && (
          <button type="button" className="btn sec stay-lock-in" onClick={once(lock.on)}>
            <Icon name="lock" />
            Lock in
          </button>
        )
      )}
      {onRemove && <RemoveStay locked={locked} organizer={lock !== undefined} onRemove={once(onRemove)} />}
      {notice}
    </div>
  );
}

/**
 * The quiet "Remove" at the foot of the stay sheet, and the question it
 * asks (design exception 69). A stay locked in cannot be removed: the
 * control is off and one line says why and what to do, and a question
 * already open folds when a lock arrives. "Keep" folds the question and
 * gives the focus back to "Remove". A tap on the question's "Remove"
 * within 600 ms of the tap that opened it is the same double tap, and is
 * ignored.
 *
 * Inputs: whether the stay is locked in, whether this member is an
 * organizer (who has "Change" just above), and what removing does.
 * Output: "Remove", or the question, or "Remove" off with its reason.
 * Examples (checked on the emulator at 390 px and 1650 px, 9 Dec 2026):
 *   not locked → "Remove"; a tap → "Remove for everyone?" "Remove" "Keep"
 *   locked, the organizer → "Remove" off, "Locked in stays can't be removed. Change the lock first."
 *   locked, the adder     → "Remove" off, "Locked in stays can't be removed. An organizer can change the lock."
 */
function RemoveStay({ locked, organizer, onRemove }: { locked: boolean; organizer: boolean; onRemove: () => void }) {
  const [asking, setAsking] = useState(false);
  const askedAt = useRef(0);
  const control = useRef<HTMLButtonElement>(null);
  const backToControl = useRef(false);
  const why = useId();
  useEffect(() => {
    if (locked) setAsking(false);
  }, [locked]);
  useEffect(() => {
    if (asking || !backToControl.current) return;
    backToControl.current = false;
    control.current?.focus({ preventScroll: true });
  }, [asking]);
  if (asking && !locked)
    return (
      <ConfirmAsk
        className="stay-ask"
        question="Remove for everyone?"
        yes="Remove"
        onYes={() => {
          if (Date.now() - askedAt.current >= 600) onRemove();
        }}
        onKeep={() => {
          backToControl.current = true;
          setAsking(false);
        }}
      />
    );
  return (
    <div className="stay-remove">
      <button
        type="button"
        ref={control}
        disabled={locked}
        aria-describedby={locked ? why : undefined}
        onClick={() => {
          askedAt.current = Date.now();
          setAsking(true);
        }}
      >
        Remove
      </button>
      {locked && (
        <p id={why} className="stay-remove-why">
          Locked in stays can't be removed. {organizer ? "Change the lock first." : "An organizer can change the lock."}
        </p>
      )}
    </div>
  );
}
