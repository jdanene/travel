import { useEffect, useRef, useState } from "react";
import { CityFold, FOLD_MS } from "../../../components/CityFold";
import { Icon } from "../../../components/Icon";
import { Notice } from "../../../components/Notice";
import { WriteNotice } from "../../../components/WriteNotice";
import { useOffline } from "../../../lib/connection";
import type { WriteResult } from "../../../lib/db";
import { nights, weekdayRange } from "../../../lib/format";
import { idFromName } from "../../../lib/ids";
import { useTripFacts } from "../../../lib/tripFacts";
import type { Area, MemberId, Stay, StayOption } from "../../../types/trip";
import { initials } from "../../../lib/initials";
import { addStay, confirmStay, editStay, removeStay, setHeart, setUnavailable, undoStay } from "../api/stay";
import { bedLine, placedStays, staleLocks, stayBuckets, stayLocks, stayRows, type Bucket } from "../lib/buckets";
import { cityOfArea, stayChanges, stayPhotos, type StayEdit } from "../lib/stay";
import { AddPlaceSheet } from "./AddPlaceSheet";
import { LockedIn, StayCard } from "./StayCard";
import { StaySheet } from "./StaySheet";
import { scenery } from "./scenery";
import "./Stay.css";

interface StayModuleProps {
  tripId: string;
  stay: Stay | undefined;
  destinations: Array<{ id: string; name: string }>;
  areas: Area[];
  /** Member id to name, for "added by" and the hearts. */
  names: Record<MemberId, string>;
  memberId: MemberId;
  /** How many friends replied "I'm in": a bucket with more than one stay locked in says how many of them have a bed (design exception 75). */
  inCount: number;
  /** The stay whose sheet is open, or null. The page holds it, so a Feed line or the map's stay card can open one stay (exception 62). */
  openStay: string | null;
  /** Opens a stay's sheet, or closes it with null. */
  onOpenStay: (id: string | null) => void;
}

/** What the Add a place sheet opens with: a city ("" for none) and, from a bucket or a "No stay yet" row, its nights. */
type Adding = { city: string; from?: string; to?: string };

/** "1 night", "7 nights"; "1 stay", "2 stays". */
const counted = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The stays whose buckets stand open. It outlives the module, which goes when another module opens, and a reload empties it. */
const openStays = new Set<string>();

/**
 * Which buckets stand open on this visit, kept as the ids of their stays,
 * so a bucket stays open while stays join it and two buckets that merge
 * are open when either was. All start closed, as Events' cities do
 * (exception 57). The page keeps them, not the module: they are still open
 * after the Map or another module, and a reload closes them all.
 *
 * Inputs: none.
 * Output: the open stays, and fold(), which opens or closes the given stays' buckets.
 * Examples (checked on the emulator at 390 px): open Bali, open the Map, open Stay → Bali is open; reload → all are closed
 */
function useOpenStays(): { open: ReadonlySet<string>; fold: (ids: string[], open: boolean) => void } {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(openStays));
  useEffect(() => {
    openStays.clear();
    for (const id of open) openStays.add(id);
  }, [open]);
  const fold = (ids: string[], isOpen: boolean) =>
    setOpen((was) => {
      const next = new Set(was);
      for (const id of ids) isOpen ? next.add(id) : next.delete(id);
      return next;
    });
  return { open, fold };
}

/**
 * The Stay module, open in place, as the owner's pick "Itinerary folds"
 * (design exception 65; owner, 3 Dec 2026: "i want the timeline to be the
 * header automatically", "if we do two airbnb for same timeline it
 * organizes under same bucket"). The stays fall into buckets of a city and
 * a stretch of nights by themselves (stayBuckets): each bucket is one soft
 * grey row, as an Events city is, with its leading stay's photo, the city,
 * the nights with weekdays, "N stays" and "Locked in" when an organizer
 * locked one. A row opens to its stay cards, then its "+ Add". Rows start
 * closed and stay as left for the visit. Once the trip's dates are
 * confirmed, nights inside them that no stay covers are a dashed "No stay
 * yet" row with its own "+ Add". Stays with no nights come last, as
 * "<City>" with "No dates yet".
 *
 * Inputs: the trip, the stay branch, the destinations and their areas, the
 * crew's names, this member, and the stay whose sheet is open with the way
 * to open or close it. Whether this device is an organizer, and the trip's
 * confirmed dates, come from the home page (useTripFacts).
 * Output: "Heart the places you like.", the rows in date order (or "No
 * places yet." before any stay; no city heading shows before a stay), then
 * "Add a place". A bucket's "+ Add" opens Add a place on its city and
 * nights; a "No stay yet" row's on its nights alone; "Add a place" on the
 * only city with places, else the first. A stay added, or a duplicate the
 * sheet finds, opens its bucket and comes into view. A tap on a card's
 * photo or name opens the stay sheet (StaySheet, exception 62), which
 * opens its bucket too, as does a Feed line or the map's stay card; there
 * an organizer locks the stay in, or undoes it with "Change"; there its
 * adder or an organizer removes a stay that is not locked in (design
 * exception 69): the sheet closes and the card, and a bucket it held
 * alone, leave every phone at once. A phone that had that sheet open
 * closes it and reads "This place was removed.". A refused or failed
 * write shows "This was not saved." (WriteNotice); a refused removal
 * brings the stay back and opens its sheet again with that line. With no
 * connection, Remove writes nothing and says "This was not saved.", so a
 * removal never waits to land unseen.
 * Examples (checked on the emulator at 390 px and 1650 px, 3 Dec 2026):
 *   the mock's stays, trip 15 Feb – 3 Mar → Bali "Mon 15 – Mon 22 Feb · 7 nights" "2 stays"; Koh Phangan "Locked in";
 *     "No stay yet" "Sun 28 Feb – Mon 1 Mar · 1 night"; Bangkok; Phuket "No dates yet"; "Add a place"
 *   tap Bali → its two cards, Kuta (3 hearts) first, then "+ Add"
 *   no stays → "No places yet.", "Add a place"
 *   RB removes the Seminyak stay, alone in its bucket → the sheet closes; the bucket goes; KA's sheet of it on another phone
 *     closes with "This place was removed." (9 Dec 2026)
 */
export function StayModule({ tripId, stay, destinations, areas, names, memberId, inCount, openStay, onOpenStay }: StayModuleProps) {
  const { organizer: isOrganizer, dates: tripDates } = useTripFacts();
  const [adding, setAdding] = useState<Adding | null>(null);
  const [failure, setFailure] = useState<WriteResult | null>(null);
  const report = (result: WriteResult) => setFailure(result.ok ? null : result);
  const { open, fold } = useOpenStays();
  const reveal = useRef<number | undefined>(undefined);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      window.clearTimeout(reveal.current);
    };
  }, []);
  const offline = useOffline();
  // The stays whose removal is on its way, so a second tap never sends it twice.
  const removing = useRef(new Set<string>());
  // The sheet open now, read when a removal's answer comes back.
  const openNow = useRef(openStay);
  openNow.current = openStay;
  // True once a stay whose sheet was open here was removed elsewhere.
  const [gone, setGone] = useState(false);
  // The stay whose Edit sheet is open, as it was when "Edit" was tapped, with the city the sheet opened on, and the
  // field to focus when "People?" opened it (design exception 75).
  const [editing, setEditing] = useState<{ id: string; before: StayOption; city: string; focus?: "guests" } | null>(null);

  const options = stay?.options ?? {};
  const hearts = stay?.hearts ?? {};
  const locks = stayLocks(stay);
  const placed = placedStays(stay, destinations);
  const cityOf = new Map(placed.map((one) => [one.id, one.city]));
  const buckets = stayBuckets(placed);
  const rows = placed.length > 0 ? stayRows(buckets, tripDates) : [];
  // Every city to offer in Add a place: the destinations, then the cities friends added, in the order they were added.
  const added = [...placed].sort((a, b) => a.at - b.at).map((one) => one.city);
  const cities = [...new Map([...destinations.map((place) => place.name), ...added].map((name) => [idFromName(name), name])).values()];
  // With exactly one city so far, "Add a place" opens on it.
  const withPlaces = cities.filter((city) => placed.some((one) => idFromName(one.city) === idFromName(city)));
  const known = placed.map((one) => ({ area: options[one.id].area, city: one.city }));
  const heartsOf = (id: string) => Object.keys(hearts[id] ?? {}).map((who) => ({ id: who, name: names[who] ?? who }));
  const opened = openStay ? options[openStay] : undefined;

  // A stay opened from the Feed or the map opens its bucket, so its card is there when the sheet closes.
  useEffect(() => {
    if (openStay && options[openStay]) {
      fold([openStay], true);
      setGone(false);
    }
  }, [openStay]);

  // A stay removed on another phone while its sheet is open here: the sheet closes and says why, and the page forgets
  // the stay, so the same listing added again later does not open by itself.
  const missing = openStay !== null && !options[openStay];
  useEffect(() => {
    if (!missing) return;
    onOpenStay(null);
    setFailure(null);
    setGone(true);
  }, [missing]);

  // A stay removed on another phone while its Edit sheet is open here: the sheet closes and says why (design exception 72).
  const editGone = editing !== null && !options[editing.id];
  useEffect(() => {
    if (!editGone) return;
    setEditing(null);
    setFailure(null);
    setGone(true);
  }, [editGone]);

  // Opens the stay's bucket, then brings its card into view once the fold has eased open (case 17).
  const show = (id: string) => {
    fold([id], true);
    window.clearTimeout(reveal.current);
    reveal.current = window.setTimeout(() => {
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.getElementById(`stay-${id}`)?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "center" });
    }, FOLD_MS + 40);
  };

  const add = async (id: string, option: StayOption) => {
    // Its bucket opens at once: the card shows on this phone before the write lands.
    fold([id], true);
    const result = await addStay(tripId, id, option);
    if (!result.ok && result.reason === "failed") report(result);
    if (result.ok) show(id);
    return result.ok;
  };

  // A lock leaves the other locks in its bucket as they are (design exception 75).
  const lock = (id: string) => {
    if (!options[id]) return;
    setFailure(null);
    void confirmStay(tripId, id, options[id].name, memberId, staleLocks(stay), stay?.lockRev).then(report);
  };
  const unlock = (id: string) => {
    setFailure(null);
    const unconfirm = Object.entries(stay?.confirmed ?? {})
      .filter(([, confirm]) => confirm.stayId === id)
      .map(([destination]) => destination);
    void undoStay(tripId, id, unconfirm, stay?.lockRev).then(report);
  };

  // Edit (design exception 72): the Edit sheet takes the stay sheet's place, as Events' does; Cancel or Save brings it back.
  const startEdit = (id: string, focus?: "guests") => {
    if (!options[id]) return;
    setFailure(null);
    setEditing({ id, before: options[id], city: cityOf.get(id) ?? "", focus });
    onOpenStay(null);
  };
  const endEdit = () => {
    if (editing && options[editing.id]) onOpenStay(editing.id);
    setEditing(null);
  };
  const saveEdit = (edit: StayEdit) => {
    if (!editing) return;
    const { id, before, city } = editing;
    endEdit();
    const live = options[id];
    if (!live) return;
    if (offline) return setFailure({ ok: false, reason: "failed" });
    // Measured against the stay as the sheet opened on it, so a field left alone keeps a friend's change made meanwhile.
    const changes = stayChanges({ ...before, city }, edit);
    // A friend who already set this same price leaves nothing to change, and no history line to write.
    if ("price" in changes && (changes.price ?? null) === (live.price ?? null)) delete changes.price;
    setFailure(null);
    void editStay(tripId, id, changes, live.price, memberId).then((result) => alive.current && report(result));
  };
  const markUnavailable = (id: string, on: boolean) => {
    if (offline) return setFailure({ ok: false, reason: "failed" });
    setFailure(null);
    void setUnavailable(tripId, id, memberId, on).then((result) => alive.current && report(result));
  };

  const remove = (id: string) => {
    if (removing.current.has(id)) return;
    setGone(false);
    if (offline) {
      setFailure({ ok: false, reason: "failed" });
      return;
    }
    setFailure(null);
    removing.current.add(id);
    onOpenStay(null);
    void removeStay(tripId, id).then((result) => {
      removing.current.delete(id);
      if (!alive.current) return;
      report(result);
      // Refused or failed: the stay is back on this phone, and its sheet opens again with the line, unless another is open.
      if (!result.ok && openNow.current === null) onOpenStay(id);
    });
  };

  const notice = <WriteNotice failure={failure} />;
  // The adder and an organizer edit a stay; "People?" takes them to its number (design exceptions 72 and 75).
  const mayEdit = (id: string) => options[id] !== undefined && (options[id].addedBy === memberId || isOrganizer);

  const cards = (bucket: Bucket) => (
    <>
      <div className="stay-grid">
        {bucket.ids.map((id) => (
          <StayCard
            key={id}
            id={id}
            option={options[id]}
            hearted={heartsOf(id)}
            you={memberId}
            onHeart={(on) => void setHeart(tripId, id, memberId, on).then(report)}
            onOpen={() => onOpenStay(id)}
            datesShown={options[id].from !== bucket.from || options[id].to !== bucket.to}
            locked={locks[id] !== undefined}
            quiet={bucket.locked && locks[id] === undefined}
            unavailable={stay?.unavailable?.[id] !== undefined}
            onSetPeople={mayEdit(id) ? () => startEdit(id, "guests") : undefined}
          />
        ))}
      </div>
      <div className="bf-add">
        <button
          type="button"
          className="stay-city-add"
          aria-label={`Add a place in ${bucket.city}${bucket.from && bucket.to ? `, ${weekdayRange(bucket.from, bucket.to)}` : ""}`}
          onClick={() => setAdding({ city: bucket.city, from: bucket.from, to: bucket.to })}
        >
          <Icon name="plus" size={16} />
          Add
        </button>
      </div>
    </>
  );

  return (
    <>
      {notice}
      {gone && <Notice>This place was removed.</Notice>}
      <p className="sub" style={{ marginBottom: 4 }}>
        Heart the places you like.
      </p>
      {placed.length === 0 && <p className="sub">No places yet.</p>}
      {rows.length > 0 && (
        <div className="bf-list">
          {rows.map((row) => {
            if (row.kind === "gap") {
              const range = weekdayRange(row.from, row.to);
              return (
                <div key={`gap-${row.from}`} className="no-stay bf-gap">
                  <div>
                    <p className="no-stay-what">No stay yet</p>
                    <p className="no-stay-when">
                      {range} · {counted(nights(row.from, row.to), "night")}
                    </p>
                  </div>
                  <button type="button" className="stay-city-add" aria-label={`Add a place in the nights with no stay, ${range}`} onClick={() => setAdding({ city: "", from: row.from, to: row.to })}>
                    <Icon name="plus" size={16} />
                    Add
                  </button>
                </div>
              );
            }
            const { bucket } = row;
            const isOpen = bucket.ids.some((id) => open.has(id));
            return (
              <CityFold
                key={bucket.key}
                id={`bucket-${bucket.key}`}
                className="bf"
                heading="h3"
                open={isOpen}
                onToggle={() => fold(bucket.ids, !isOpen)}
                head={<BucketHead bucket={bucket} lead={options[bucket.ids[0]]} locked={bucket.ids.filter((id) => locks[id] !== undefined).map((id) => ({ ...(options[id].guests ? { guests: options[id].guests } : {}), unavailable: stay?.unavailable?.[id] !== undefined }))} inCount={inCount} />}
              >
                {() => cards(bucket)}
              </CityFold>
            );
          })}
        </div>
      )}
      <button type="button" className="btn sec stay-add" onClick={() => setAdding({ city: withPlaces.length === 1 ? withPlaces[0] : (cities[0] ?? "") })}>
        <Icon name="link" />
        Add a place
      </button>
      <StaySheet
        option={opened}
        city={openStay ? (cityOf.get(openStay) ?? "") : ""}
        addedBy={opened ? (names[opened.addedBy] ?? opened.addedBy) : ""}
        hearted={openStay ? heartsOf(openStay) : []}
        you={memberId}
        onHeart={(on) => openStay && void setHeart(tripId, openStay, memberId, on).then(report)}
        onClose={() => onOpenStay(null)}
        locked={openStay !== null && locks[openStay] !== undefined}
        lock={isOrganizer && openStay ? { on: () => lock(openStay), off: () => unlock(openStay) } : undefined}
        onRemove={openStay && mayEdit(openStay) ? () => remove(openStay) : undefined}
        onEdit={openStay && mayEdit(openStay) ? () => startEdit(openStay) : undefined}
        onSetPeople={openStay && mayEdit(openStay) ? () => startEdit(openStay, "guests") : undefined}
        initialsOf={(member) => initials(names[member] ?? member)}
        unavailable={openStay ? stay?.unavailable?.[openStay] : undefined}
        onUnavailable={openStay ? (on) => markUnavailable(openStay, on) : undefined}
        notice={notice}
      />
      <AddPlaceSheet
        open={editing !== null}
        editing={editing?.before}
        focus={editing?.focus}
        locked={editing && locks[editing.id] !== undefined ? { organizer: isOrganizer } : undefined}
        onSave={saveEdit}
        destinations={destinations}
        cities={cities}
        city={editing?.city}
        from={editing?.before.from}
        to={editing?.before.to}
        cityOfArea={() => null}
        areas={areas}
        known={[]}
        memberId={memberId}
        onClose={endEdit}
        onAdd={() => Promise.resolve(true)}
        onShow={() => {}}
      />
      <AddPlaceSheet
        open={adding !== null}
        destinations={destinations}
        cities={cities}
        city={adding?.city}
        from={adding?.from}
        to={adding?.to}
        cityOfArea={(area) => cityOfArea(area, { areas, destinations, known })}
        areas={areas}
        known={Object.keys(options)}
        memberId={memberId}
        onClose={() => setAdding(null)}
        onAdd={add}
        onShow={show}
      />
    </>
  );
}

/**
 * What a bucket's row says before its chevron (design exception 65): the
 * leading stay's photo, the city with "Locked in" when an organizer locked
 * one ("2 locked in" for two), the nights with their weekdays and how many,
 * and how many stays. With more than one stay locked in, a third line says
 * how many of the friends who are in have a bed (bedLine, design exception
 * 75): plain and muted when all do, a black chip in bold when some do not,
 * so a gap stands out by shape and weight, not by colour alone.
 * A photo that does not load gives way to the area's scenery, as on a card.
 *
 * Inputs: bucket — from stayBuckets; lead — its first stay; locked — its
 *   stays locked in, with their people and their "Unavailable" mark;
 *   inCount — how many friends replied "I'm in".
 * Output: the row's parts, laid out by Stay.css's .bf grid.
 * Examples (checked on the emulator at 390 px):
 *   Bali, 15–22 Feb, two stays → the Kuta photo, "Bali", "Mon 15 – Mon 22 Feb · 7 nights", "2 stays"
 *   Phuket, no dates           → its scenery, "Phuket", "No dates yet", "1 stay"
 *   (14 Dec 2026) Bali with stays for 5 and 3 locked in, 9 in → "2 locked in", and "8 of 9 in have a bed" in a black chip
 */
function BucketHead({ bucket, lead, locked, inCount }: { bucket: Bucket; lead: StayOption; locked: Array<{ guests?: number; unavailable: boolean }>; inCount: number }) {
  const fallback = scenery(idFromName(lead.area), lead.destination ?? "");
  const beds = bedLine(locked, inCount);
  return (
    <>
      <img
        key={lead.url}
        className="bf-thumb"
        src={stayPhotos(lead)[0] ?? fallback}
        alt=""
        onError={(event) => {
          if (event.currentTarget.src !== fallback) event.currentTarget.src = fallback;
        }}
      />
      <span className="bf-top">
        <span className="city-name">{bucket.city}</span>
        {bucket.locked && <LockedIn className="locked-chip" count={locked.length} />}
      </span>
      <span className="bf-when">
        {bucket.from && bucket.to ? (
          <>
            <span>{weekdayRange(bucket.from, bucket.to)}</span> · <span>{counted(nights(bucket.from, bucket.to), "night")}</span>
          </>
        ) : (
          "No dates yet"
        )}
      </span>
      <span className="sub">{counted(bucket.ids.length, "stay")}</span>
      {beds && (
        <span className={beds.short ? "bf-beds short" : "bf-beds"}>
          <Icon name="bed" size={16} />
          {beds.text}
        </span>
      )}
    </>
  );
}
