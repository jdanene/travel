import { Avatars, type Person } from "../../../components/Avatars";
import { Icon } from "../../../components/Icon";
import { idFromName } from "../../../lib/ids";
import type { StayOption } from "../../../types/trip";
import { priceParts, ratingLine, stayPhotos, stayWhen } from "../lib/stay";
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
}

/**
 * One stay option in the Stay list, as an Airbnb-style card (exception
 * 10): the overview a friend scans to compare places, with the depth one
 * tap away (design exception 62; owner, 1 Dec 2026: "formating is off use
 * HCI", "it should atleast move to a modal to highlight it ... so we can
 * see the pics"). Top to bottom: the photo strip with the heart on its
 * corner; the name, bold; where and when, muted ("Kuta · 15–22 Feb · 7
 * nights"); the price as the one strong figure, what each guest pays in
 * bold with the total after it, muted ("$428 each · $2,140 total"; with no
 * guests, the total in bold; with no price, no line); the rating, muted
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
 * per row in the desktop column.
 * Examples (checked on the emulator at 390 px and 1650 px, 1 Dec 2026):
 *   the owner's Kuta room → six pictures with dots and the heart, "Luxury 4BR Tropical Oasis Huge Pool walk to Beach",
 *     "Kuta · 15–22 Feb · 7 nights", "$428 each" in bold then "· $2,140 total", "★ 4.88 · 26 reviews", "Open listing" and the hearts
 *   tap its name → the stay sheet
 *   a stay added before exception 62 → its photo, its name, "Uluwatu", "Open listing"
 */
export function StayCard({ id, option, hearted, you, onHeart, onOpen }: StayCardProps) {
  const on = hearted.some((person) => person.id === you);
  const fallback = scenery(idFromName(option.area), option.destination ?? "");
  const where = [option.area, stayWhen(option)].filter(Boolean).join(" · ");
  const price = priceParts(option);
  const rating = ratingLine(option);
  return (
    <article className="srw" id={`stay-${id}`}>
      <div className="srw-photo">
        <PhotoStrip photos={stayPhotos(option)} fallback={fallback} name={option.name} onOpen={onOpen} />
        <button type="button" className="heart" aria-pressed={on} aria-label={`Heart ${option.name}, ${hearted.length}`} onClick={() => onHeart(!on)}>
          <Icon name="heart" />
          {hearted.length}
        </button>
      </div>
      <button type="button" className="srw-name" aria-haspopup="dialog" onClick={onOpen}>
        {option.name}
      </button>
      <p className="cap srw-line">{where}</p>
      {price && (
        <p className="srw-price">
          <b>{price.each ?? price.total}</b>
          {price.each && <span className="srw-after"> · {price.total}</span>}
        </p>
      )}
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
