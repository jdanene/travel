import { useEffect, useId, useRef, useState } from "react";
import { DateField } from "../../../components/Calendar";
import { Sheet } from "../../../components/Sheet";
import { idFromName } from "../../../lib/ids";
import { readLink, roomFacts, type ReadLink } from "../../../lib/reader";
import type { Area, StayOption } from "../../../types/trip";
import { datesAndGuests, listingLink, ratingLine, readPrice, roomLine, stayId, type StayEdit } from "../lib/stay";
import { scenery } from "./scenery";

interface AddPlaceSheetProps {
  open: boolean;
  destinations: Array<{ id: string; name: string }>;
  /** Every city to offer: the destinations, then the cities friends added. */
  cities: string[];
  /** The city the sheet opens with: the bucket the friend tapped Add in, else the only city so far, else the first; "" for none (a "No stay yet" row). */
  city?: string;
  /** The nights the sheet opens with: those of the bucket or the "No stay yet" row the friend tapped Add in (design exception 65). */
  from?: string;
  to?: string;
  /** The city a listing's area is in (cityOfArea), so the reader's answer picks the city. */
  cityOfArea: (area: string | undefined) => string | null;
  /** The month the calendar opens on: the trip season's first month. */
  startMonth?: string;
  areas: Area[];
  /** The ids already in the list, to catch a duplicate before any call. */
  known: string[];
  memberId: string;
  onClose: () => void;
  /** Saves the option; resolves false when the listing turned out to be there already. */
  onAdd: (id: string, option: StayOption) => Promise<boolean>;
  /** Brings an existing card into view (case 17). */
  onShow: (id: string) => void;
  /**
   * Opens the sheet as "Edit" on this stay, as it was when "Edit" was tapped (design exception 72); absent when adding.
   * city, from and to then hold the stay's own.
   */
  editing?: StayOption;
  /** For an edit of a stay locked in: its city and nights are off, and whether this member is an organizer, for the line that says why. */
  locked?: { organizer: boolean };
  /** Saves the edit: the sheet's fields as the stay should now be (stayChanges() finds what changed). */
  onSave?: (edit: StayEdit) => void;
  /** "guests" when "People?" opened the edit: that field takes focus (design exception 75). */
  focus?: "guests";
}

type Reading = { state: "idle" } | { state: "reading"; url: string } | { state: "read"; url: string; found: ReadLink | null };

/**
 * Add a place (20/5): paste a link, check the city, give the dates if you
 * have them, check what the reader found, and add it. The city comes from
 * the link: the area the reader read names it (cityOfArea; design
 * exception 65), unless the friend picked or typed one since pasting; the
 * pills still change it, and when the reader finds nothing the city is the
 * friend's to pick, as before. The sheet opens on the city and nights of
 * the bucket the friend tapped Add in, on the nights alone from a "No
 * stay yet" row, and on the only city, else the first, from "Add a place".
 * The new stay lands in its bucket by the bucket rule, with no step to
 * choose one. When the reader finds nothing (Booking.com
 * always), the same positions hold inputs for the name, the area and
 * "sleeps"; that is a normal path, not a failure (exception 4).
 *
 * Inputs: whether it is open, the destinations and their areas, the ids
 * already listed, this member, and what closing, adding and showing do.
 * Output: the sheet. Text that is not an Airbnb or Booking.com link gets
 * "Paste an Airbnb or Booking.com link." and no call (case 15). A listing
 * already in the list closes the sheet and brings its card into view.
 * "Add to Bali" works with a name alone. Any city is allowed (owner, 24
 * Nov 2026); the dates are optional, picked on the shared calendar (any
 * day, opening on the season's first month), and check-out is after check-in ("Check-out is after check-in.").
 * An Airbnb link fills check-in, check-out and "People splitting" from its own
 * check_in, check_out and guests (datesAndGuests), as days typed by hand,
 * even outside the trip's season; the friend may change them before
 * adding. "People splitting" shows for every link (design exception 75: how many split a stay is never hidden). The reader's rooms and
 * rating show under the name when it found them (design exception 62);
 * when the reader is down, everything can still be typed, as before.
 * "Price for the stay (optional)" sits beside "People splitting" (under it on a
 * phone), for any link: the total in US dollars, typed, because no site's
 * page gives it (readPrice). A price it cannot read gets "Type the total in
 * dollars, like 2140" when the friend leaves the field or adds, and the
 * place is not added until it is fixed or cleared.
 *
 * The same sheet edits a stay (design exception 72; owner, 13 Dec 2026:
 * "should be able to edit a listering"), as Events' sheet edits an event:
 * "Edit" heads it, the Name and Area fields come first in place of the
 * link, which never changes, then the city, the nights, "People splitting" and the
 * price as above, filled with the stay's own, and "Save". There is no
 * reader and no preview. On a stay locked in, the city pills and the two
 * days are off, with one line that says why; a lock that arrives while the
 * sheet is open puts them back as they were and turns them off.
 * Examples (checked on the emulator against the deployed reader):
 *   an Airbnb room       → its photo, name, "area · sleeps N · added by you", "Add to Bali"
 *   an Airbnb room with check_in, check_out and guests=5 (not yet checked on screen) → the two days and "People splitting" 5 filled in; with a reader of exception 62, "4 bedrooms · 4 beds · 3 baths · ★ 4.88 · 26 reviews"
 *   a Booking.com hotel  → "Add the name and area.", the Name, Area and Sleeps inputs
 *   "about 2k" in the price, then Tab → "Type the total in dollars, like 2140" (seen at 390 px, 1 Dec 2026); "$2,140" → saved as 2140 (readPrice test)
 *   "Add" in the Koh Phangan group → the sheet opens with Koh Phangan picked
 *   "Add" in the Bali bucket of 15–22 Feb → Bali picked, check-in Mon 15 Feb, check-out Mon 22 Feb (3 Dec 2026)
 *   "Add" on "No stay yet", then a room the reader places in a Phuket area → Sun 28 Feb – Mon 1 Mar and no city, then "Phuket"
 *     and "Add to Phuket" once the reader answers (3 Dec 2026, the reader's answer stubbed on the emulator)
 *   "Edit" on a stay → "Edit", its name, area, city, nights and price filled in, "Save" (13 Dec 2026)
 *   "Edit" on a stay locked in → the city pills and the days off; "Locked in stays keep their city and nights. Change the lock first."
 *   "People?" on a card → "Edit" with "People splitting" focused; 5 and "Save" → the card reads "5 people" (14 Dec 2026)
 */
export function AddPlaceSheet({
  open,
  destinations,
  cities,
  city: startCity,
  from: startFrom,
  to: startTo,
  cityOfArea,
  startMonth,
  areas,
  known,
  memberId,
  onClose,
  onAdd,
  onShow,
  editing,
  locked,
  onSave,
  focus,
}: AddPlaceSheetProps) {
  const [text, setText] = useState("");
  const [city, setCity] = useState(startCity ?? cities[0] ?? "");
  const [typing, setTyping] = useState(false);
  /** True once the friend picks or types a city after pasting: the reader's answer then leaves their choice alone. */
  const cityChosen = useRef(false);
  /** The link being read; a late answer for another link, or after the sheet closed, changes nothing. */
  const readingUrl = useRef<string | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reading, setReading] = useState<Reading>({ state: "idle" });
  const [name, setName] = useState("");
  /** The area, typed: an edit only; adding takes the reader's area, else the city. */
  const [area, setArea] = useState("");
  const [sleeps, setSleeps] = useState("");
  const [guests, setGuests] = useState("");
  const guestsField = useRef<HTMLInputElement>(null);
  const [price, setPrice] = useState("");
  /** True once the friend has left the price field or pressed Add: the refusal waits until then, so typing "2,1" on the way to "2,140" is not told off. */
  const [priceChecked, setPriceChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  // Each opening starts on the city it was opened from (owner, 24 Nov 2026: "we are at the city.. it should auto show city"); a pill still changes it.
  // An Add in a bucket or a "No stay yet" row also starts on its nights (design exception 65).
  useEffect(() => {
    if (!open) return;
    setCity(startCity ?? cities[0] ?? "");
    setTyping(false);
    cityChosen.current = false;
    setFrom(startFrom ?? "");
    setTo(startFrom && startTo ? startTo : "");
    // An edit starts on what the stay holds (design exception 72).
    if (editing) {
      setName(editing.name);
      setArea(editing.area);
      setGuests(editing.guests ? String(editing.guests) : "");
      setPrice(editing.price ? String(editing.price) : "");
    }
    // Only a new opening resets the city and the nights; a new list of cities while open does not.
  }, [open, startCity, startFrom, startTo]);

  // "People?" opened this edit: the number of people takes focus, after the sheet focused its first field (design exception 75).
  useEffect(() => {
    if (!open || focus !== "guests") return;
    guestsField.current?.focus();
    guestsField.current?.scrollIntoView({ block: "center" });
  }, [open, focus]);

  // A lock that arrives while an edit is open puts the city and the nights back as they were: they are the lock's now.
  useEffect(() => {
    if (!open || !locked) return;
    setCity(startCity ?? "");
    setTyping(false);
    setFrom(startFrom ?? "");
    setTo(startFrom && startTo ? startTo : "");
  }, [open, locked !== undefined]);

  const url = listingLink(editing ? editing.url : text);
  const place = city.trim().slice(0, 60);
  const destination = destinations.find((candidate) => idFromName(candidate.name) === idFromName(place))?.id;
  const here = areas.filter((candidate) => candidate.destination === destination);
  const datesOk = !to || (from !== "" && from < to);
  const found = reading.state === "read" ? reading.found : null;
  const readArea = found?.area && here.find((candidate) => idFromName(candidate.name) === idFromName(found.area!))?.name;
  const finalName = (found?.name ?? name).trim().slice(0, 120);
  const finalArea = (editing ? area.trim() : readArea) || place;
  const typedSleeps = Number.parseInt(sleeps, 10);
  const finalSleeps = found?.sleeps ?? (typedSleeps >= 1 && typedSleeps <= 50 ? typedSleeps : undefined);
  const typedGuests = Number.parseInt(guests, 10);
  const finalGuests = typedGuests >= 1 && typedGuests <= 50 ? typedGuests : undefined;
  const finalPrice = readPrice(price);
  const facts = found ? roomFacts(found) : {};
  const foundLine = [roomLine({ bedrooms: facts.bedrooms, beds: facts.beds, baths: facts.baths }), ratingLine(facts)].filter(Boolean).join(" · ");

  const reset = () => {
    setText("");
    setReading({ state: "idle" });
    readingUrl.current = null;
    setName("");
    setArea("");
    setTyping(false);
    setFrom("");
    setTo("");
    setSleeps("");
    setGuests("");
    setPrice("");
    setPriceChecked(false);
    setSaving(false);
  };
  const close = () => {
    reset();
    onClose();
  };

  const paste = (value: string) => {
    setText(value);
    const link = listingLink(value);
    if (!link) {
      readingUrl.current = null;
      return setReading({ state: "idle" });
    }
    const id = stayId(link.href);
    if (known.includes(id)) {
      close();
      return onShow(id);
    }
    // The link's own nights and guests, as if typed; whatever it does not carry stays as it was.
    const carried = datesAndGuests(link);
    if (carried.from) {
      setFrom(carried.from);
      setTo(carried.to ?? "");
    }
    if (carried.guests) setGuests(String(carried.guests));
    const href = link.href;
    setReading({ state: "reading", url: href });
    readingUrl.current = href;
    cityChosen.current = false;
    void readLink(href).then((result) => {
      if (readingUrl.current !== href) return;
      setReading({ state: "read", url: href, found: result });
      // The listing's area names its city, unless the friend picked one since pasting; a reader that found nothing leaves it to them.
      const where = cityOfArea(result?.area);
      if (!where || cityChosen.current) return;
      setTyping(false);
      setCity(where);
    });
  };

  const add = async () => {
    if (!url || !finalName || !place || !datesOk) return;
    if (finalPrice === null) return setPriceChecked(true);
    setSaving(true);
    const id = stayId(url.href);
    const option: StayOption = {
      ...(destination ? { destination } : {}),
      city: place,
      url: url.href,
      name: finalName,
      area: finalArea.slice(0, 60),
      addedBy: memberId,
      at: Date.now(),
      ...(from ? { from } : {}),
      ...(from && to ? { to } : {}),
      ...(finalSleeps ? { sleeps: finalSleeps } : {}),
      ...(finalGuests ? { guests: finalGuests } : {}),
      ...(finalPrice ? { price: finalPrice } : {}),
      ...facts,
      ...(found?.photoUrl ? { photoUrl: found.photoUrl } : {}),
    };
    const added = await onAdd(id, option);
    close();
    if (!added) onShow(id);
  };

  // An edit sends the fields as they now stand; a locked stay's city and nights stay as the sheet opened on them.
  const save = () => {
    if (!editing || !onSave || !finalName || !place || !datesOk) return;
    if (finalPrice === null) return setPriceChecked(true);
    const nightsFrom = locked ? startFrom : from || undefined;
    const nightsTo = locked ? startTo : (from && to) || undefined;
    onSave({
      name: finalName,
      area: finalArea.slice(0, 60),
      city: locked ? startCity : place,
      destination: locked ? editing.destination : destination,
      from: nightsFrom,
      to: nightsFrom ? nightsTo : undefined,
      guests: finalGuests,
      price: finalPrice,
    });
    reset();
  };

  const lockedWhy = useId();

  return (
    <Sheet open={open} title={editing ? "Edit" : "Add a place"} onClose={close}>
      {editing ? (
        <>
          <label className="field">
            <small>Name</small>
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} autoComplete="off" />
          </label>
          <label className="field">
            <small>Area</small>
            <input value={area} onChange={(event) => setArea(event.target.value)} maxLength={60} autoComplete="off" />
          </label>
          {locked && (
            <p id={lockedWhy} className="sub stay-edit-why">
              Locked in stays keep their city and nights. {locked.organizer ? "Change the lock first." : "An organizer can change the lock."}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="sub" style={{ margin: "4px 0 12px" }}>
            Paste an Airbnb or Booking.com link.
          </p>
          <label className="field">
            <small>Link</small>
            <input value={text} onChange={(event) => paste(event.target.value)} inputMode="url" placeholder="airbnb.com/rooms/…" autoComplete="off" />
          </label>
          {text.trim() !== "" && !url && (
            <p className="field-error" role="alert">
              Paste an Airbnb or Booking.com link.
            </p>
          )}
        </>
      )}
      <div className="pills" role="group" aria-label="City" aria-describedby={locked ? lockedWhy : undefined} style={{ margin: "4px 0 10px" }}>
        {cities.map((candidate) => (
          <button
            key={candidate}
            type="button"
            className="pill"
            disabled={locked !== undefined}
            aria-pressed={!typing && idFromName(candidate) === idFromName(place)}
            onClick={() => {
              setTyping(false);
              cityChosen.current = true;
              setCity(candidate);
            }}
          >
            {candidate}
          </button>
        ))}
        <button
          type="button"
          className="pill"
          disabled={locked !== undefined}
          aria-pressed={typing}
          onClick={() => {
            setTyping(true);
            cityChosen.current = true;
            setCity("");
          }}
        >
          + City
        </button>
      </div>
      {typing && (
        <label className="field">
          <small>City</small>
          <input value={city} onChange={(event) => setCity(event.target.value)} maxLength={60} autoFocus autoComplete="off" />
        </label>
      )}
      <DateField label="Check-in (optional)" placeholder="Pick a day" from={from} startMonth={startMonth} onPick={(day) => setFrom(day)} disabled={locked !== undefined} aria-describedby={locked ? lockedWhy : undefined} />
      <DateField label="Check-out (optional)" placeholder="Pick a day" from={to} startMonth={from ? from.slice(0, 7) : startMonth} onPick={(day) => setTo(day)} disabled={locked !== undefined} aria-describedby={locked ? lockedWhy : undefined} />
      {!datesOk && (
        <p className="field-error" role="alert">
          Check-out is after check-in.
        </p>
      )}
      <div className="stay-numbers">
        <label className="field">
          <small>People splitting (optional)</small>
          <input ref={guestsField} value={guests} onChange={(event) => setGuests(event.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" autoComplete="off" />
        </label>
        <label className="field">
          <small>Price for the stay (optional)</small>
          <input
            value={price}
            onChange={(event) => setPrice(event.target.value.slice(0, 20))}
            onBlur={() => setPriceChecked(true)}
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={priceChecked && finalPrice === null}
            aria-describedby={priceChecked && finalPrice === null ? "stay-price-error" : undefined}
          />
        </label>
      </div>
      {priceChecked && finalPrice === null && (
        <p id="stay-price-error" className="field-error" role="alert">
          Type the total in dollars, like 2140
        </p>
      )}
      {reading.state === "reading" && <div className="place-preview" aria-busy="true" aria-label="Reading the link" />}
      {reading.state === "read" && (
        <>
          <img className="place-preview" src={found?.photoUrl ?? scenery(idFromName(finalArea), destination ?? "")} alt="" />
          {found?.name ? (
            <p className="h3" style={{ marginTop: 10 }}>
              {found.name}
            </p>
          ) : (
            <>
              <p className="sub" style={{ margin: "10px 0 8px" }}>
                Add the name.
              </p>
              <label className="field">
                <small>Name</small>
                <input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} />
              </label>
            </>
          )}
          {foundLine && <p className="sub place-found">{foundLine}</p>}
          {found?.sleeps ? null : (
            <label className="field">
              <small>Sleeps</small>
              <input value={sleeps} onChange={(event) => setSleeps(event.target.value)} inputMode="numeric" />
            </label>
          )}
          <p className="sub" style={{ fontSize: 14 }}>
            {[finalArea, finalSleeps ? `sleeps ${finalSleeps}` : null, "added by you"].filter(Boolean).join(" · ")}
          </p>
        </>
      )}
      {editing ? (
        <button type="button" className="btn" style={{ marginTop: 14 }} disabled={!finalName || !place || !datesOk} onClick={save}>
          Save
        </button>
      ) : (
        <button type="button" className="btn" style={{ marginTop: 14 }} disabled={!url || !finalName || !place || !datesOk || saving || reading.state === "reading"} onClick={() => void add()}>
          {place ? `Add to ${place}` : "Add"}
        </button>
      )}
    </Sheet>
  );
}
