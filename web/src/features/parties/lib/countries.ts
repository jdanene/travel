import type { DestinationId, TripInfo } from "../../../types/trip";

/**
 * The parties context's rules for countries: the order of its places, and
 * the Events country filter (owner, 25 Nov
 * 2026: "we need to be able to filter events by country. The default is all
 * country"). An event has no country of its own: it lists under one of the
 * trip's destinations (the rules refuse any other), and the destination
 * carries the country (info/destinations, from data/places.json). So the
 * chips follow the destinations that hold something, and a new country
 * shows as soon as one of its destinations does.
 */

/** What the Events list shows by place: one country's name, or "all". */
export type CountryFilter = string;

type Destinations = TripInfo["destinations"] | undefined;

/**
 * The country a destination lies in, trimmed.
 *
 * Inputs: destinations — info/destinations, which may be missing; id — a destination id.
 * Output: the country, or undefined for an unknown destination or one with no country.
 * Examples (checked through countryChips() in countries.test.ts):
 *   bali → "Indonesia"; an id the trip does not have → undefined
 */
function countryOf(destinations: Destinations, id: DestinationId): string | undefined {
  return destinations?.[id]?.country?.trim() || undefined;
}

/** The country that always comes last (owner, 1 Dec 2026: "Australia fixed at the bottom"). */
const LAST_COUNTRY = "Australia";

/**
 * The order of the trip's places everywhere in Events: by country, then by
 * city (owner, 1 Dec 2026: "sorted by country then internally we sort by
 * City"), each from A to Z, with Australia last. A destination the trip
 * does not have, or one with no country, comes after the other countries
 * and before Australia. Names are compared as the page shows them, without
 * regard to case.
 *
 * Inputs: destinations — info/destinations, which may be missing.
 * Output: a comparison of two destination ids, for sort().
 * Examples (each is a test in countries.test.ts):
 *   the trip's thirteen, by id → Bali; Manila; Singapore; Bangkok, Koh Phangan, Koh Samui, Phuket; Hanoi, Ho Chi Minh City;
 *     Brisbane, Melbourne, Perth, Sydney
 *   Sydney, an unknown id, a place with no country, Phuket → Phuket, the unknown id, the place, Sydney
 */
export function byCountryThenCity(destinations: Destinations): (a: DestinationId, b: DestinationId) => number {
  const rank = (country: string | undefined) => (country === LAST_COUNTRY ? 2 : country === undefined ? 1 : 0);
  const compare = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });
  return (a, b) => {
    const [countryA, countryB] = [countryOf(destinations, a), countryOf(destinations, b)];
    return (
      rank(countryA) - rank(countryB) ||
      compare(countryA ?? "", countryB ?? "") ||
      compare(destinations?.[a]?.name ?? a, destinations?.[b]?.name ?? b) ||
      compare(a, b)
    );
  };
}

/** One country of the Events list and its cities; no country for the places that have none. */
export interface CountryGroup<City> {
  country?: string;
  cities: City[];
}

/**
 * The Events list's two levels: each country, then its cities (owner, 1 Dec
 * 2026: "at the top lvl we see country then we see cities in country"), in
 * the order of byCountryThenCity().
 *
 * Inputs: destinations — info/destinations; cities — the list's groups, one
 * per destination, in any order.
 * Output: the countries, each with its cities; a country with no city in
 * the list is not there, and the places with no country share one group.
 * Examples (each is a test in countries.test.ts):
 *   Sydney, Phuket, Bali, Bangkok → Indonesia: Bali; Thailand: Bangkok, Phuket; Australia: Sydney
 *   an id the trip lacks, Bali    → Indonesia: Bali; no country: the id
 */
export function groupByCountry<City extends { destination: DestinationId }>(destinations: Destinations, cities: City[]): Array<CountryGroup<City>> {
  const inOrder = byCountryThenCity(destinations);
  const groups = new Map<string | undefined, City[]>();
  for (const city of [...cities].sort((a, b) => inOrder(a.destination, b.destination))) {
    const country = countryOf(destinations, city.destination);
    groups.set(country, [...(groups.get(country) ?? []), city]);
  }
  return [...groups].map(([country, inIt]) => ({ country, cities: inIt }));
}

/**
 * The country chips after "All countries": one per country whose
 * destinations hold an event or a venue the trip knows, each country once,
 * in the order the Events list draws them (byCountryThenCity). A destination the trip does not have, or one with no
 * country, makes no chip; its events show under "All countries" only.
 *
 * Inputs: destinations — info/destinations; listed — the destination of
 * every event (parties/shows) and every known venue (places/venues).
 * Output: the countries, in that order; empty when nothing is listed.
 * Examples (each is a test in countries.test.ts):
 *   Phuket, Singapore and Bali events, a Koh Phangan, a Koh Samui and a Bangkok venue → Indonesia, Singapore, Thailand
 *   the same with a Brisbane, a Sydney, a Hanoi, a Ho Chi Minh City and a Manila venue
 *     → Indonesia, Philippines, Singapore, Thailand, Vietnam, Australia
 *   an event at a destination with no country, one in Bali → Indonesia
 */
export function countryChips(destinations: Destinations, listed: Array<{ destination: DestinationId }>): string[] {
  const holding = new Set(listed.map((place) => place.destination));
  const countries = Object.keys(destinations ?? {})
    .filter((id) => holding.has(id))
    .sort(byCountryThenCity(destinations))
    .map((id) => countryOf(destinations, id))
    .filter((country): country is string => country !== undefined);
  return [...new Set(countries)];
}

/**
 * The country the list opens on: the device's last pick while it is a
 * chip and there are two chips or more (one country leaves nothing to
 * filter, and its row is hidden), else "all".
 *
 * Inputs: stored — the device's last pick, or null; chips — countryChips().
 * Output: a chip's country, or "all".
 * Examples (each is a test in countries.test.ts):
 *   "Thailand" stored, chips Indonesia, Thailand → "Thailand"
 *   "Australia" stored, its events removed      → "all"
 */
export function pickCountry(stored: string | null, chips: string[]): CountryFilter {
  return chips.length > 1 && stored !== null && chips.includes(stored) ? stored : "all";
}

/**
 * Says whether the list keeps a destination's venues and events under a
 * country: "all" keeps every destination, known or not.
 *
 * Inputs: country — the filter; destinations — info/destinations; id — the destination.
 * Output: true when the list keeps it.
 * Examples (each is a test in countries.test.ts):
 *   "Thailand", phuket          → true
 *   "Thailand", an unknown id   → false; under "all" → true
 */
export function inCountry(country: CountryFilter, destinations: Destinations, id: DestinationId): boolean {
  return country === "all" || countryOf(destinations, id) === country;
}
