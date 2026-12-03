import { placeWhat } from "../../features/map/lib/places";
import { venueKey } from "../../features/parties/lib/shows";
import { idFromName } from "../../lib/ids";
import { initials } from "../../lib/initials";
import { nights, weekdayDate, weekdayRange } from "../../lib/format";
import { every } from "../../features/parties/lib/detail";
import { priceLine, ratingLine } from "../../features/stay/lib/stay";
import type { Pin, PinEvent } from "../../types/pin";
import type { Trip } from "../../types/trip";
import { datesSettled } from "./modules";

/**
 * Every pin of the trip's map in one list, for every destination at once:
 * the stay options, every club, and friends' places. The map holds them all and only moves its camera between
 * destinations; it never hides a pin. It lives in app/ because it joins
 * stay, parties and places; the map feature only draws what it is given.
 *
 * Stay pins: one per stay option, at the centre of its area, because a
 * listing gives no exact position (D10); an unknown area puts the pin at
 * the destination's centre (case 33). None while the dates are not
 * confirmed (exception 3).
 * Venue pins: one per venue of places/venues that has a position, so a tap
 * on any club in Events lands on its pin and shows it among the other
 * places (owner, 25 Nov 2026: "if I tap a club I should be transported to
 * the map"; 26 Nov 2026: "just show all clubs on map", which replaces
 * "every major club will get a pin, not every club"; exception 47). A club
 * not found on OpenStreetMap sits at its area's centre. The Events filter
 * does not touch the map. A friend's party at
 * another venue gets no pin (case 34); its row still shows in Events.
 * Friends' places: one per entry in places/custom ("Add to map"), where
 * the friend put it, with its kind's icon, its link and who added it.
 *
 * Inputs: trip — the whole trip.
 * Output: the pins, stays first, then venues, then friends' places. A venue's card line is its own line (or
 * its area) and its next show this season, or "nothing announced yet"; it also carries its events this season
 * with their tags, weekly nights first, then by date, so the map can list who plays there, search them and
 * filter them. A stay carries its nights, its price line and its listing's rating (exception 62) and its listing's link when it has them.
 * Examples (each is a test in pins.test.ts):
 *   Savaya with a show on 13 Feb, Klymax (big) with none, Mrs Sippy (small) with none → three pins:
 *     Savaya "Club on the cliffs · next show Sat 13 Feb", Klymax "Bali · nothing announced yet", Mrs Sippy "Bali · nothing announced yet"
 *   a stay option before the dates are confirmed    → no stay pin; after → a pin at its area's centre
 *   Savaya's show on 13 Feb, tagged big             → its pin's events: [{ when "Sat 13 Feb", name "Peggy Gou", tags ["big"] }]
 *   a stay from 15 to 21 Feb with an https listing  → when "Mon 15 – Sun 21 Feb · 6 nights", link its listing
 *   Kai adds "Dope waterfall", tagged Waterfall     → line "Waterfall · added by KA"; with no kind or tag → "Added by KA"
 *   a stay rated 4.88 from 26 reviews, $2,140 for 6 nights → rating "★ 4.88 · 26 reviews", price "$2,140 total · $357 a night"
 *   Kai adds "Sunset bar", Food                     → a place pin, line "Food · added by KA", even with no event anywhere
 */
/** "6 nights", "1 night". */
const nightsWord = (count: number) => (count === 1 ? "1 night" : `${count} nights`);

export function pins(trip: Trip): Pin[] {
  const areas = trip.places?.areas ?? {};
  const venues = trip.places?.venues ?? {};
  const destinations = trip.info?.destinations ?? {};

  const stays: Pin[] = [];
  if (datesSettled(trip)) {
    for (const [stayId, option] of Object.entries(trip.stay?.options ?? {})) {
      const area = Object.values(areas).find((candidate) => idFromName(candidate.name) === idFromName(option.area));
      const centre = area ?? (option.destination ? destinations[option.destination] : undefined);
      if (centre?.lat === undefined || centre.lng === undefined) continue;
      const facts = [option.area, option.sleeps ? `sleeps ${option.sleeps}` : null].filter(Boolean).join(" · ");
      const rating = ratingLine(option);
      const price = priceLine(option);
      stays.push({
        id: `stay:${stayId}`,
        kind: "stay",
        destination: option.destination ?? area?.destination ?? "",
        name: option.name,
        lat: centre.lat,
        lng: centre.lng,
        line: facts,
        ...(option.from && option.to ? { when: `${weekdayRange(option.from, option.to)} · ${nightsWord(nights(option.from, option.to))}` } : {}),
        ...(price ? { price } : {}),
        ...(rating ? { rating } : {}),
        ...(/^https:\/\/\S+$/.test(option.url ?? "") ? { link: option.url } : {}),
      });
    }
  }

  // Each venue's first event this season, by venueKey().
  const nextShow = new Map<string, string>();
  for (const show of Object.values(trip.parties?.shows ?? {})) {
    const key = venueKey(show.destination, show.venue);
    if (!nextShow.has(key) || show.date < nextShow.get(key)!) nextShow.set(key, show.date);
  }

  // Each venue's events this season, by venueKey(): weekly nights first, then by date, as the Events list has them.
  const eventsAt = new Map<string, PinEvent[]>();
  const inOrder = Object.entries(trip.parties?.shows ?? {}).sort(
    ([, a], [, b]) => Number(!a.weekly) - Number(!b.weekly) || a.date.localeCompare(b.date) || a.artist.localeCompare(b.artist),
  );
  for (const [id, show] of inOrder) {
    const key = venueKey(show.destination, show.venue);
    const event = { id, when: show.weekly ? every(show.weekly) : weekdayDate(show.date), name: show.artist, tags: Object.keys(trip.parties?.showTags?.[id] ?? {}) };
    eventsAt.set(key, [...(eventsAt.get(key) ?? []), event]);
  }

  const places: Pin[] = Object.entries(venues).flatMap(([venueId, venue]) => {
    // A venue with no position is no use to the map.
    if (typeof venue.lat !== "number" || typeof venue.lng !== "number") return [];
    const key = venueKey(venue.destination, venue.name);
    const next = nextShow.get(key);
    const where = venue.line ?? (venue.areaId ? areas[venue.areaId]?.name : undefined) ?? destinations[venue.destination]?.name ?? "";
    const when = next ? `next show ${weekdayDate(next)}` : "nothing announced yet";
    return [{ id: `venue:${venueId}`, kind: "venue" as const, destination: venue.destination, name: venue.name, lat: venue.lat, lng: venue.lng, line: where ? `${where} · ${when}` : when, events: eventsAt.get(key) ?? [] }];
  });

  const members = trip.crew?.members ?? {};
  const custom: Pin[] = Object.entries(trip.places?.custom ?? {}).map(([placeId, place]) => {
    const what = placeWhat(place.kind, place.tag);
    const by = `added by ${initials(members[place.addedBy]?.name ?? place.addedBy)}`;
    return {
      id: `place:${placeId}`,
      kind: "place",
      destination: place.destination,
      name: place.name,
      lat: place.lat,
      lng: place.lng,
      // A place with no word for what it is reads "Added by KA" (owner, 1 Dec 2026: "remove other").
      line: what ? `${what} · ${by}` : `A${by.slice(1)}`,
      icon: place.kind,
      ...(place.tag ? { tag: place.tag } : {}),
      link: place.link,
      description: place.description,
      photo: place.photo,
      addedBy: place.addedBy,
    };
  });

  return [...stays, ...places, ...custom];
}
