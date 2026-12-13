import { useEffect, useState } from "react";
import type { Person } from "../../../components/Avatars";
import { Icon } from "../../../components/Icon";
import { Notice } from "../../../components/Notice";
import { failureWords } from "../../../components/noticeWords";
import type { WriteResult } from "../../../lib/db";
import { placeName } from "../../../lib/place";
import { eventsLink } from "../../../lib/share";
import type { DestinationId, MemberId, Trip } from "../../../types/trip";
import { addShow, makeTag, setIn, type PartyDraft } from "../api/parties";
import { byTagName, eventShown, eventsList, tagChips, tripTags, type EventsFilter } from "../lib/tags";
import { countryChips, groupByCountry, inCountry } from "../lib/countries";
import { clubOf } from "../lib/club";
import { areaShown, placeOf, type MapPlace } from "../lib/detail";
import { adderName, whoIsIn } from "../lib/going";
import { lastSeason, lastSeasonRest, lastYearLines } from "../lib/lastYear";
import { EVENTS_WINDOW } from "../lib/window";
import { venueKey, type KnownVenue, type ListedShow } from "../lib/shows";
import { AddPartySheet, addSheetChoices } from "./AddPartySheet";
import { CityFold, FOLD_MS } from "../../../components/CityFold";
import { ClubSheet } from "./ClubSheet";
import { EventSheet } from "./EventSheet";
import { CountryChips, EventsFilterChips, useEventsCountry, type OpenCities } from "./EventsFilter";
import { LastSeason, LastYearLine } from "./LastYearLine";
import { ShareButton } from "../../../components/ShareButton";
import { ShowRow } from "./ShowRow";
import { VenueIcon } from "./VenueIcon";
import "./Parties.css";

interface PartiesBlockProps {
  tripId: string;
  trip: Trip;
  /** This device's member; null on the shared events page: nothing writes and no crew shows. */
  memberId: MemberId | null;
  isOrganizer: boolean;
  /** Opens the Map module: on one place from the show sheet, or as it was from "See on the map ›" (12/5). */
  onSeeMap?: (place?: MapPlace) => void;
  /** The Events filter, shared with the map: a tag's slug or "all" (useEventsFilter). */
  filter: EventsFilter;
  onFilter: (next: EventsFilter) => void;
  /** The cities that stand open, kept by the page (useOpenCities). */
  cities: OpenCities;
  /** On the shared events page: each event's own page, which its row links to instead of opening the sheet. */
  eventHref?: (showId: string) => string;
}

/**
 * The Events module (code: parties), opened in place (12/5) with the
 * content of screen 20/7: "Who's playing", then each country with its cities under it, Australia last
 * (groupByCountry, exception 57). A city is one row, its name and how many events the filters leave it,
 * and is closed at first; a tap opens or closes it.
 * An open city holds every venue the trip knows with its picture as its icon when it has one, and its shows (weekly
 * ones first, then by date), with the last-year line where a weekend is
 * empty and "Last season:" under a venue with nothing announced. Open from
 * the start; it never waits on the dates. A tap on a show opens its sheet.
 * In the app a tap on any club's heading opens the Map on it
 * (exception 30); on the shared page, which has no map, a tap on any
 * venue's heading opens its club sheet (ClubSheet, exception 37).
 * At the top, one chip per tag the trip has ("Big nights" first), "All · 27"
 * and, for a member, "+" to make a new tag: by default the list holds the
 * events tagged Big nights, the big venues with nothing announced, and
 * every friend's event (lib/tags.ts); the device remembers the choice. A
 * tag with nothing under it says "No events tagged yet. Open an event to
 * add it." Each row shows its other tags as grey labels; any member puts
 * the trip's tags on an event or takes them off in its show sheet. Above
 * the tags, with two countries or more, "All countries" and one chip per
 * country (lib/countries.ts); a country and a tag combine, "All · N" counts
 * the events in the picked country, and the device remembers the country.
 * An event saved in another country opens "All countries", and any saved
 * event's city opens, so it stays in sight.
 *
 * Beside "+ Add", a member's "Share" hands out the shared events page,
 * /trip/<id>/events (owner, 25 Nov 2026: "share all the events to my
 * friends so they can see it"); each show sheet shares its own event.
 * With no member (that shared page) the same list is read-only: no "+ Add",
 * no "Share", no "+" tag, no tag edits, no "I'm in", and no crew, no
 * faces, counts, names or initials; each row links to its event's page.
 *
 * Inputs: the trip id, the trip from the one listener, this device's
 * member and organizer mark, a way to open the map, and on the shared
 * page each event's address.
 * Output: the list, the show sheet, the club sheet and the Add an event sheet. With no
 * shows and no venues, "Nothing announced yet." and the Add button. A
 * refused or failed write shows one notice above the list; the listener
 * already put the data back. A show removed while its sheet is open closes
 * the sheet with "This event was removed." The show sheet is EventSheet,
 * the one a Feed line about an event also opens (exception 70).
 * Examples (checked on the emulator at 375 px and 1650 px):
 *   the seeded trip  → "Big nights" picked; Indonesia: Bali, closed; Thailand: Koh Phangan, closed
 *   tap "Bali"       → Savaya with its picture, then Atlas Beach Club … Potato Head with nothing announced; a second tap closes it
 *   tap "All · 27"   → Bali: Mrs Sippy … Savaya, then the venues with nothing announced; Koh Phangan: Eden Garden, Half Moon Festival, … Haad Rin Beach
 *   tap "Peggy Gou"  → the show sheet; its place row opens the Map on Savaya with its card open
 *   the "See on the map" row under the list (the event sheet's map row: mark, words, chevron) → the Map with every place
 *   an event you added, its sheet's "Edit" → the edit sheet in place of the show sheet; Cancel or Save brings the show sheet back; Remove does not
 *   tap "Savaya" in the app → the Map opens on Savaya with its card open; a club with no pin has a plain heading
 *   tap "Savaya" on the shared page → its club sheet: picture, "Uluwatu, Bali, Indonesia", "Website", "Instagram", "Google Maps"
 *   tap "I'm in"     → filled at once, "1 in" with your initials, on the row and in the sheet
 *   any member, Peggy Gou's sheet, remove Big nights → Peggy Gou leaves the default list; Savaya with it when it has no other Big nights event
 *   tap "Share" on a desktop → "Copied"; the clipboard holds <origin>/trip/<id>/events
 *   memberId null    → the same groups and chips; no Add, Share, "+", "I'm in", faces or counts; a row opens /trip/<id>/events/<showId>
 *   tap "Thailand", then "Big nights" → only Thailand, with the cities that have Big nights; "All · N" counts Thailand's events
 */
export function PartiesBlock({ tripId, trip, memberId, isOrganizer, onSeeMap, filter, onFilter: setFilter, cities, eventHref }: PartiesBlockProps) {
  const [adding, setAdding] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  // The venue heading whose club sheet is open.
  const [clubAt, setClubAt] = useState<{ destination: DestinationId; name: string; area?: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // The row a friend's "Add" found already listed; scrolled to once it is drawn.
  const [rowToShow, setRowToShow] = useState<string | null>(null);
  const viewer = { memberId, isOrganizer };
  const shows = trip.parties?.shows ?? {};
  const destinationNames = trip.info?.destinations ?? {};
  // Every place is named with its country: "Bali, Indonesia" (owner, 24 Nov 2026).
  const nameOf = (id: string) => (destinationNames[id] ? placeName(destinationNames[id].name, destinationNames[id].country) : id);
  const photoOf = new Map(Object.values(trip.places?.venues ?? {}).map((venue) => [venueKey(venue.destination, venue.name), venue.photoUrl]));
  const areas = trip.places?.areas ?? {};
  const lastYear = Object.values(trip.parties?.lastYear ?? {});

  const known: KnownVenue[] = Object.values(trip.places?.venues ?? {}).map((venue) => ({
    name: venue.name,
    destination: venue.destination,
    area: venue.areaId ? areas[venue.areaId]?.name : undefined,
  }));
  const tags = tripTags(trip);
  const chips = tagChips(tags);
  const countries = countryChips(destinationNames, [...Object.values(shows), ...known]);
  const [country, setCountry] = useEventsCountry(countries);
  const here = (destination: string) => inCountry(country, destinationNames, destination);
  // The country and the tag combine: Thailand and Big nights list the Big nights in Thailand.
  const groups = eventsList(shows, known, filter, tags).filter((group) => here(group.destination));
  // A row the friend just added or edited stays in sight: its city opens, and another country than the picked one opens "All countries".
  const keepInSight = (destination: string) => {
    if (!here(destination)) setCountry("all");
    cities.fold([destination], true);
  };
  // A last-year line shows inside its venue, so it follows the venue in or out of the list.
  const lines = lastYearLines(Object.values(shows), lastYear, EVENTS_WINDOW);
  const tagsOf = (id: string) => [...(tags.byShow[id] ?? [])];
  // The row's grey labels: the event's tags but the picked one, Big nights first, then by name.
  const rowTags = (id: string) =>
    tagsOf(id)
      .filter((tag) => tag !== filter)
      .sort(byTagName(tags.names))
      .map((tag) => tags.names[tag] ?? tag);

  const report = (result: WriteResult) => {
    if (result.ok) return;
    setProblem(failureWords(result.reason, "Only the friend who added it, or the organizer, can change it."));
  };
  const run = (pending: Promise<WriteResult>) => {
    setProblem(null);
    void pending.then(report);
  };

  // The shared page shows no crew: nobody's marks or name ever reach its rows.
  const going = (id: string): Person[] => whoIsIn(trip, id, viewer.memberId);
  const adderOf = (show: ListedShow) => adderName(trip, show, viewer.memberId);
  const setInFor = (id: string) => (isIn: boolean) => viewer.memberId && run(setIn(tripId, id, trip.parties?.shows?.[id], viewer.memberId, isIn));

  // After the render that draws the row: under "Big nights" a listed show at another venue first needs "All".
  useEffect(() => {
    if (!rowToShow) return;
    // Once its city has eased open, so the scroll aims where the row ends up.
    window.setTimeout(() => {
      const row = document.getElementById(`show-${rowToShow}`);
      row?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      row?.focus({ preventScroll: true });
    }, FOLD_MS + 40);
    setRowToShow(null);
  }, [rowToShow]);

  const showRow = (id: string) => {
    setAdding(false);
    if (shows[id] && !eventShown(filter, id, shows[id], tags)) setFilter("all");
    if (shows[id]) keepInSight(shows[id].destination);
    setRowToShow(id);
  };

  // Adding only: an edit runs in the show sheet's own edit sheet (EventSheet).
  const save = (draft: PartyDraft) => {
    if (!viewer.memberId) return;
    keepInSight(draft.destination);
    setProblem(null);
    void addShow(tripId, trip, draft, viewer.memberId).then((result) => {
      if (!result.ok && result.reason === "listed") return showRow(result.id);
      report(result);
    });
    setAdding(false);
  };

  const choices = addSheetChoices(trip, memberId);
  const canAdd = viewer.memberId !== null && choices.destinations.length > 0;
  const tripName = trip.info?.name ?? "";

  return (
    <div className="parties">
      {problem && <Notice>{problem}</Notice>}
      <div className="parties-top">
        <h2 className="h3">Who's playing</h2>
        {viewer.memberId !== null && (
          <div className="parties-acts">
            <ShareButton url={eventsLink(window.location.origin, tripId)} text={tripName} className="parties-share" />
            {canAdd && (
              <button type="button" className="parties-add" onClick={() => setAdding(true)}>
                <Icon name="plus" />
                Add
              </button>
            )}
          </div>
        )}
      </div>
      <CountryChips country={country} countries={countries} onChoose={setCountry} />
      {(chips.length > 0 || viewer.memberId !== null) && (
        <EventsFilterChips
          filter={filter}
          chips={chips}
          total={Object.values(shows).filter((show) => here(show.destination)).length}
          onChoose={setFilter}
          onMake={viewer.memberId !== null ? (tag, name) => makeTag(tripId, tag, name) : undefined}
        />
      )}
      {groups.length === 0 && (
        <p className="sub parties-empty">
          {filter === "all"
            ? "Nothing announced yet."
            : `No events tagged yet${country === "all" ? "" : ` in ${country}`}.${viewer.memberId === null ? "" : " Open an event to add it."}`}
        </p>
      )}
      {groupByCountry(destinationNames, groups).map(({ country: land, cities: inIt }) => (
        <section key={land ?? ""} className="country" aria-label={land}>
          {land && <h3 className="place">{land}</h3>}
          {inIt.map(({ destination, venues: venueGroups }) => {
            const isOpen = cities.open.has(destination);
            return (
              <CityFold
                key={destination}
                id={`city-${destination}`}
                head={<CityHead name={destinationNames[destination]?.name ?? destination} count={venueGroups.reduce((sum, venue) => sum + venue.shows.length, 0)} />}
                open={isOpen}
                onToggle={() => cities.fold([destination], !isOpen)}
              >
                {() =>
                  venueGroups.map((venue) => {
                    const area = areaShown(venue.name, venue.area, nameOf(destination));
                    const place = placeOf({ destination, venue: venue.name }, trip.places);
                    // The map pins every club with a position (app/lib/pins.ts; exception 47), so every club's heading opens it.
                    const pinned = place?.kind === "venue";
                    const line = place?.line;
                    const venueLines = lines.filter((one) => venueKey(one.destination, one.venue) === venue.key);
                    const items = [
                      ...venueLines.map((one) => ({ date: one.from, line: one, show: null as ListedShow | null })),
                      ...venue.shows.map((show) => ({ date: show.weekly ? "" : show.date, line: null, show })),
                    ].sort((a, b) => a.date.localeCompare(b.date));
                    return (
                      <div key={venue.key} className="venue-group">
                        <h5 className="venue">
                          {onSeeMap ? (
                            // In the app a tap on a club opens the map on its pin, among the other places (owner, 25 Nov 2026; exception 30).
                            place && pinned ? (
                              <button type="button" className="venue-go" onClick={() => onSeeMap(place)} aria-label={`${venue.name}, show on the map`}>
                                <VenueHead icon={photoOf.get(venue.key)} name={venue.name} area={area} line={line} />
                                {/* The same mark as the event sheet's place row: both open our Map (owner, 25 Nov 2026: "be consistent"). */}
                                <span className="venue-pin" aria-hidden="true">
                                  <Icon name="map" size={18} />
                                </span>
                              </button>
                            ) : (
                              <VenueHead icon={photoOf.get(venue.key)} name={venue.name} area={area} line={line} />
                            )
                          ) : (
                            // The shared page has no map: a tap on a club opens its sheet, with its picture, website, Instagram and Google Maps (exception 37). No icon marks it (owner, 25 Nov 2026: "remove the info icon from the clubs").
                            <button
                              type="button"
                              className="venue-go"
                              aria-haspopup="dialog"
                              aria-label={`${venue.name}, about this club`}
                              onClick={() => setClubAt({ destination, name: venue.name, ...(venue.area ? { area: venue.area } : {}) })}
                            >
                              <VenueHead icon={photoOf.get(venue.key)} name={venue.name} area={area} line={line} />
                            </button>
                          )}
                        </h5>
                        {venue.shows.length === 0 && <LastSeason shows={lastSeason(destination, venue.name, lastYear)} />}
                        {items.map(({ line: weekend, show }) =>
                          weekend ? (
                            <LastYearLine key={`line-${weekend.from}`} line={weekend} />
                          ) : (
                            show && (
                              <ShowRow
                                key={show.id}
                                show={show}
                                going={going(show.id)}
                                you={viewer.memberId}
                                addedByName={adderOf(show)}
                                tags={rowTags(show.id)}
                                onIn={setInFor(show.id)}
                                onOpen={() => setDetail(show.id)}
                                href={eventHref?.(show.id)}
                              />
                            )
                          ),
                        )}
                        {/* Who else played here last year: the weeknights the weekend lines leave out (exception 48). */}
                        {venue.shows.length > 0 && <LastSeason announced shows={lastSeasonRest(destination, venue.name, lastYear, venueLines)} />}
                      </div>
                    );
                  })
                }
              </CityFold>
            );
          })}
        </section>
      ))}
      {onSeeMap && groups.length > 0 && (
        // The way an event's sheet goes to our map (owner, 26 Nov 2026: "the way events get to map is better than having a
        // button that says see on map"): the Map's mark, the words, a chevron, the whole row the target.
        <button type="button" className="show-where show-where-go see-map" onClick={() => onSeeMap()}>
          <Icon name="map" size={20} />
          <span className="show-where-text">See on the map</span>
          <Icon name="chev" size={18} />
        </button>
      )}
      <EventSheet
        tripId={tripId}
        trip={trip}
        memberId={memberId}
        isOrganizer={isOrganizer}
        showId={detail}
        onShow={setDetail}
        onSeeMap={onSeeMap}
        onProblem={setProblem}
        onSaved={keepInSight}
      />
      <ClubSheet club={clubAt ? clubOf(clubAt, trip) : undefined} onClose={() => setClubAt(null)} />
      <AddPartySheet open={adding} {...choices} onClose={() => setAdding(false)} onSave={save} onRemove={() => {}} />
    </div>
  );
}

/**
 * A venue's heading in the Events list: its picture, its name, its area
 * and its one plain line.
 *
 * Inputs: icon — the picture's address, if any; name; area — shown after a
 * dot when it is not the destination; line — "Club on the cliffs", if any.
 * Output: the icon and the words, for a heading or the button inside one.
 * Examples (checked on screen): Savaya → its picture, "Savaya · Uluwatu", "Club on the cliffs"
 */
function VenueHead({ icon, name, area, line }: { icon: string | undefined; name: string; area: string | null | undefined; line: string | undefined }) {
  return (
    <>
      <VenueIcon url={icon} />
      <span className="venue-name">
        <b>{name}</b>
        {area && <span className="sub"> · {area}</span>}
        {line && <span className="venue-line">{line}</span>}
      </span>
    </>
  );
}

/**
 * What an Events city's row says before its chevron (CityFold): its name,
 * and how many events the filters leave it.
 *
 * Inputs: name — the city; count — its events under the filters.
 * Output: the two parts of the row.
 * Examples (checked on the emulator at 390 px): Bali, 9 → "Bali", "9 events"; one event → "1 event"
 */
function CityHead({ name, count }: { name: string; count: number }) {
  return (
    <>
      <span className="city-name">{name}</span>
      <span className="sub">{count === 1 ? "1 event" : `${count} events`}</span>
    </>
  );
}
