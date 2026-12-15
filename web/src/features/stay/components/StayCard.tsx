import { Fragment } from "react";
import { Avatars, type Person } from "../../../components/Avatars";
import { Icon } from "../../../components/Icon";
import { idFromName } from "../../../lib/ids";
import type { StayOption } from "../../../types/trip";
import { priceWasHint, ratingLine, splitParts, stayPhotos, stayWhen } from "../lib/stay";
import { PhotoStrip } from "./PhotoStrip";
import { scenery } from "./scenery";

interface StayCardProps {
  id: string;
  option: StayOption;
  hearted: Person[];
  you: string;
  onHeart: (on: boolean) => void;
  /** Opens this stay's sheet (StaySheet), where its photos and every fact are large. */
  onOpen: () => void;
  /** False when the stay's nights are its bucket's: its row says them, so the card's where line is the area alone (exception 65). */
  datesShown: boolean;
  /** True when an organizer locked this stay in: "Locked in" sits on its photo. */
  locked: boolean;
  /** True for the other stays of a bucket with a lock: their photo, name and price go quieter; the heart still works. */
  quiet: boolean;
  /** True when a friend marked the stay "Unavailable" (design exception 72). */
  unavailable: boolean;
  /** For the stay's adder or an organizer only: opens Edit at the number of people, which "People?" asks for (design exception 75). */
  onSetPeople?: () => void;
}

/**
 * One stay option in the Stay list, as an Airbnb-style card (exception
 * 10): the overview a friend scans to compare places, with the depth one
 * tap away (design exception 62; owner, 1 Dec 2026: "formating is off use
 * HCI", "it should atleast move to a modal to highlight it ... so we can
 * see the pics"). Top to bottom: the photo strip with the heart on its
 * corner; the name, bold; where and when, muted ("Kuta · 15–22 Feb · 7
 * nights"); the key line, the price with how many people split it and
 * what each pays, the people and the share in bold (design exception 75,
 * below); the rating, muted
 * and plain ("★ 4.88 · 26 reviews"); then "Open listing" with who hearted it.
 *
 * Inputs: the option, who hearted it, this member, and what a heart tap
 * and opening the sheet do.
 * Output: the card, with the id "stay-<id>" so the page can bring it into
 * view (case 17). A tap on the photo or the name opens the stay sheet; the
 * heart, "Open listing" and the strip's arrows keep their own jobs, and a
 * swipe only moves the photos. Every line wraps and none is cut; cards in
 * a row line up, photo and name on top, "Open listing" at the foot. A
 * photo that fails to load gives way to the next, then to the area's
 * scenery (case 18). The module lays cards one per row on a phone and two
 * per row in the desktop column. Inside a bucket (design exception 65) the
 * where line drops the nights its row already says; a locked stay has
 * "Locked in" on its photo's top left, a status that takes no taps, and
 * the other stays of its bucket go quieter. Design exception 72: a stay a
 * friend marked unavailable reads "Unavailable" over its name, plain words,
 * with its photo and price at lower contrast; it keeps its place, its
 * heart and its lock, and still opens. A price that changed reads
 * "· was $3,429" after it, muted, with the price before the last change.
 * Design exception 75: the price line is the card's key line and always
 * shows, because how many people split a stay is never hidden: "$3,429 ·
 * 5 people · $686 each", the people and the share in bold; with no
 * people, "$3,429 total" then "People?", a button for the adder or an
 * organizer that opens Edit at that number, or "People not set" for
 * everyone else; with no price, the people alone.
 * Examples (checked on the emulator at 390 px and 1650 px, 1 Dec 2026):
 *   the owner's Kuta room → six pictures with dots and the heart, "Luxury 4BR Tropical Oasis Huge Pool walk to Beach",
 *     "Kuta · 15–22 Feb · 7 nights", "$428 each" in bold then "· $2,140 total", "★ 4.88 · 26 reviews", "Open listing" and the hearts
 *   tap its name → the stay sheet
 *   a stay added before exception 62 → its photo, its name, "Uluwatu", "Open listing"
 *   in the Bali bucket of 15–22 Feb: Kuta 15–22 Feb → "Kuta"; Seminyak 16–22 Feb → "Seminyak · 16–22 Feb · 6 nights" (3 Dec 2026)
 *   the locked Haad Rin stay → "Locked in" on its photo; a second stay in its bucket → its photo, name and price at half strength
 *   (13 Dec 2026) price changed $3,429 → $3,600 → "$3,600 total · was $3,429"; marked unavailable → "Unavailable" over the name
 *   (14 Dec 2026) $3,429 for 5 → "$3,429 · 5 people · $686 each"; no people, the adder → "$3,429 total · People?", a tap → Edit,
 *     the number field focused; another friend → "$3,429 total · People not set"
 */
export function StayCard({ id, option, hearted, you, onHeart, onOpen, datesShown, locked, quiet, unavailable, onSetPeople }: StayCardProps) {
  const on = hearted.some((person) => person.id === you);
  const fallback = scenery(idFromName(option.area), option.destination ?? "");
  const where = [option.area, datesShown ? stayWhen(option) : null].filter(Boolean).join(" · ");
  const split = splitParts(option);
  const rating = ratingLine(option);
  const was = priceWasHint(option);
  // The key line's parts in order, each kept whole; " · " goes between them.
  const parts = [
    split.price && (split.each ? <span key="price">{split.price}</span> : <b key="price">{split.price}</b>),
    split.people ? (
      <b key="people" className="srw-people">{split.people}</b>
    ) : onSetPeople ? (
      <button key="people" type="button" className="srw-ask srw-people" aria-haspopup="dialog" aria-label={`People? Set how many split ${option.name}`} onClick={onSetPeople}>
        People?
      </button>
    ) : (
      <span key="people" className="srw-unset srw-people">
        People not set
      </span>
    ),
    split.each && <b key="each">{split.each}</b>,
    was && (
      <span key="was" className="srw-after">
        {was}
      </span>
    ),
  ].filter(Boolean);
  return (
    <article className={["srw", quiet && "quiet", unavailable && "gone"].filter(Boolean).join(" ")} id={`stay-${id}`}>
      <div className="srw-photo">
        <PhotoStrip photos={stayPhotos(option)} fallback={fallback} name={option.name} onOpen={onOpen} />
        {locked && <LockedIn className="locked-tag" />}
        <button type="button" className="heart" aria-pressed={on} aria-label={`Heart ${option.name}, ${hearted.length}`} onClick={() => onHeart(!on)}>
          <Icon name="heart" />
          {hearted.length}
        </button>
      </div>
      {unavailable && <p className="srw-gone">Unavailable</p>}
      <button type="button" className="srw-name" aria-haspopup="dialog" onClick={onOpen}>
        {option.name}
      </button>
      <p className="cap srw-line">{where}</p>
      <p className="srw-price">
        {parts.map((part, index) => (
          <Fragment key={index}>
            {/* The dot holds to the part before it, so a wrapped line never starts with one. */}
            {index > 0 && <span className="srw-dot">{" · "}</span>}
            <span className="srw-part">{part}</span>
          </Fragment>
        ))}
      </p>
      {rating && <p className="cap srw-line">{rating}</p>}
      <div className="l">
        <a href={option.url} target="_blank" rel="noopener noreferrer">
          Open listing
        </a>
        <Avatars people={hearted} you={you} />
      </div>
    </article>
  );
}

/**
 * "Locked in": the status an organizer's lock gives a stay and its bucket
 * (design exception 65). It is words with the padlock, never a button. A
 * bucket with more than one stay locked in says how many (design exception 75).
 *
 * Inputs: className — "locked-tag" over a card's photo, "locked-chip" on a
 *   bucket's row, "stay-locked" in the stay sheet; count — the bucket's
 *   stays locked in, 1 when absent.
 * Output: the tag.
 * Examples (checked on the emulator at 390 px): the Koh Phangan row → "Locked in" beside "Koh Phangan";
 *   the Bali row with two stays locked in → "2 locked in" (14 Dec 2026)
 */
export function LockedIn({ className, count = 1 }: { className: string; count?: number }) {
  return (
    <span className={className}>
      <Icon name="lock" />
      {count > 1 ? `${count} locked in` : "Locked in"}
    </span>
  );
}
