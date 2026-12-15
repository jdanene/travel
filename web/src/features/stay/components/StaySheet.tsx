import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Avatars, type Person } from "../../../components/Avatars";
import { ConfirmAsk } from "../../../components/ConfirmAsk";
import { Icon } from "../../../components/Icon";
import { Sheet } from "../../../components/Sheet";
import { idFromName } from "../../../lib/ids";
import { initials } from "../../../lib/initials";
import type { StayOption } from "../../../types/trip";
import { peopleWord, priceParts, pricesBefore, priceWasLine, ratingParts, reviewsPage, roomLine, stayPhotos, stayWhen, unavailableLine } from "../lib/stay";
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
  /** For the stay's adder or an organizer only: puts the Edit sheet in this one's place (design exception 72). */
  onEdit?: () => void;
  /** For the stay's adder or an organizer only: puts the Edit sheet in this one's place at the number of people, which "People?" asks for (design exception 75). */
  onSetPeople?: () => void;
  /** A member's initials from their id, for who changed the price and who marked the stay unavailable. */
  initialsOf: (member: string) => string;
  /** A friend's "Unavailable" mark on the stay, or none (design exception 72). */
  unavailable?: { by: string; at: number };
  /** Marks the stay unavailable, or takes the mark off; absent on a device that has not joined. */
  onUnavailable?: (on: boolean) => void;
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
 * Design exception 72 adds three things. Under the price, each price the
 * stay had before, newest first, as a muted line of words: "Was $3,429 ·
 * changed 13 Dec by DO" (a stay with no price now keeps the group for
 * these lines alone). Under the two actions, beside "Open listing" where a
 * friend checks Airbnb, the quiet "Mark unavailable" for everyone; a tap
 * turns that same spot into "Unavailable for 17–22 Feb · marked 13 Dec by
 * DO" with the quiet "Still available", which takes the mark off. And
 * "Edit", quiet like "Remove" and before it, for the adder and an
 * organizer, locked stays too: it puts the Edit sheet in this one's place.
 * Words that report a state (the history, the mark's line) are plain text
 * and take no tap.
 *
 * Design exception 75: the people who split the stay lead the room line,
 * "5 people · 3 bedrooms · 4 beds · 2 baths", and the price reads "for 5
 * people". A stay with no number reads "People?" there, a button for the
 * adder or an organizer that opens Edit at that number, or "People not
 * set" for everyone else. A bucket may hold several stays locked in, so
 * "Lock in" never moves another stay's lock, and "Change" undoes this one.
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
 *   (13 Dec 2026) the adder → "Edit" and "Remove" at the foot; after a price change, "$3,600 total" then "Was $3,429 · changed 13 Dec by DO"
 *   any friend, "Mark unavailable" → "Unavailable for 17–22 Feb · marked 13 Dec by KA" "Still available"; a tap → "Mark unavailable"
 */
export function StaySheet({ option, onClose, ...rest }: StaySheetProps) {
  return (
    <Sheet open={option !== undefined} title={option?.name ?? ""} titleHidden onClose={onClose}>
      {option && <StayDetail option={option} {...rest} />}
    </Sheet>
  );
}

function StayDetail({ option, city, addedBy, hearted, you, onHeart, locked, lock, onRemove, onEdit, onSetPeople, initialsOf, unavailable, onUnavailable, notice }: Omit<StaySheetProps, "onClose" | "option"> & { option: StayOption }) {
  // The last tap on "Lock in", "Change" or "Remove": a second tap within 600 ms is the same tap, so it never undoes the first.
  const lastTap = useRef(0);
  // "Mark unavailable" and "Still available" swap in one spot, apart from the lock and "Remove", so they keep their own last tap.
  const lastMark = useRef(0);
  const once = (act: () => void, last = lastTap) => () => {
    const now = Date.now();
    if (now - last.current < 600) return;
    last.current = now;
    act();
  };
  const on = hearted.some((person) => person.id === you);
  const where = [...new Set([option.area, city].filter(Boolean))].join(", ");
  const price = priceParts(option);
  const priceMore = price && [price.each ? price.total : null, price.night, option.guests ? `for ${peopleWord(option.guests)}` : null].filter(Boolean).join(" · ");
  const when = stayWhen(option);
  const room = roomLine(option);
  const { stars, reviews } = ratingParts(option);
  const reviewsAt = reviewsPage(option.url);
  const before = pricesBefore(option);
  return (
    <div className="stay-detail">
      <PhotoStrip photos={stayPhotos(option)} fallback={scenery(idFromName(option.area), option.destination ?? "")} name={option.name} />
      <div className="stay-group">
        <p className="stay-name">{option.name}</p>
        {where && <p className="sub">{where}</p>}
      </div>
      {(price || before.length > 0) && (
        <div className="stay-group">
          {price && <p className="stay-figure">{price.each ?? price.total}</p>}
          {priceMore && <p className="sub">{priceMore}</p>}
          {before.map((entry, index) => (
            <p key={`${entry.at}-${index}`} className="sub stay-was">
              {priceWasLine(entry, initialsOf(entry.by))}
            </p>
          ))}
        </div>
      )}
      <div className="stay-group stay-facts">
        {when && <p>{when}</p>}
        {/* How many split it is never hidden (design exception 75): a stay with no number asks for it, or says it is not set. */}
        {option.guests ? (
          room && <p>{room}</p>
        ) : (
          <p>
            {onSetPeople ? (
              <button type="button" className="stay-ask-people" aria-haspopup="dialog" onClick={onSetPeople}>
                People?
              </button>
            ) : (
              <b className="stay-unset">People not set</b>
            )}
            {room && ` · ${room}`}
          </p>
        )}
      </div>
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
      {onUnavailable && (
        <div className="stay-avail">
          {unavailable && <p className="stay-avail-line">{unavailableLine(option, unavailable.at, initialsOf(unavailable.by))}</p>}
          <button type="button" className="stay-quiet" onClick={once(() => onUnavailable(!unavailable), lastMark)}>
            {unavailable ? "Still available" : "Mark unavailable"}
          </button>
        </div>
      )}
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
      {onRemove && <RemoveStay locked={locked} organizer={lock !== undefined} onRemove={once(onRemove)} onEdit={onEdit} />}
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
 * "Edit" (design exception 72), when given, sits before "Remove" in the same
 * quiet style and is never off: a locked stay's name and price still change.
 *
 * Inputs: whether the stay is locked in, whether this member is an
 * organizer (who has "Change" just above), what removing does, and what
 * "Edit" does.
 * Output: "Edit" and "Remove", or the question, or "Remove" off with its reason.
 * Examples (checked on the emulator at 390 px and 1650 px, 9 Dec 2026):
 *   not locked → "Remove"; a tap → "Remove for everyone?" "Remove" "Keep"
 *   locked, the organizer → "Remove" off, "Locked in stays can't be removed. Change the lock first."
 *   locked, the adder     → "Remove" off, "Locked in stays can't be removed. An organizer can change the lock."
 */
function RemoveStay({ locked, organizer, onRemove, onEdit }: { locked: boolean; organizer: boolean; onRemove: () => void; onEdit?: () => void }) {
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
      {onEdit && (
        <button type="button" className="stay-edit" aria-haspopup="dialog" onClick={onEdit}>
          Edit
        </button>
      )}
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
