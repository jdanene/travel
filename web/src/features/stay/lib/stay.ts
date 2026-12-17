import { dayMonth, dayRange, nights } from "../../../lib/format";
import { idFromName } from "../../../lib/ids";
import type { Area, PriceWas, StayOption } from "../../../types/trip";

/**
 * Reads a pasted text as an Airbnb or Booking.com link.
 * Inputs: text — whatever the friend pasted.
 * Output: the URL when it is an https address on airbnb.<any>, abnb.me or
 * booking.com; otherwise null, and no call is made (case 15).
 * Examples (checked by hand):
 *   "https://www.airbnb.com/rooms/1"   → the URL
 *   "villa in Uluwatu"                 → null
 */
export function listingLink(text: string): URL | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  const listing = isAirbnb(url) || url.hostname.replace(/^(www|m)\./, "") === "booking.com";
  return url.protocol === "https:" && listing ? url : null;
}

/**
 * The id of a stay option, made from its listing address, so the same
 * listing pasted twice, by one friend or two at once, is one card (case 17).
 * The query string goes (dates, guests), Airbnb's country domains count as
 * one, and Booking.com's language suffix goes.
 *
 * Inputs: url — a listing address.
 * Output: lower-case letters, digits and hyphens, at most 120 characters.
 * Examples (tests in stay.test.ts):
 *   https://www.airbnb.com/rooms/12345?check_in=…  → "airbnb-rooms-12345"
 *   https://www.airbnb.co.uk/rooms/12345           → the same id
 */
export function stayId(url: string): string {
  const address = new URL(url);
  const host = address.hostname.replace(/^(www|m)\./, "");
  const site = host.startsWith("airbnb.") ? "airbnb" : host.replace(/\.[a-z]+$/, "");
  const path = address.pathname.replace(/\.[a-z]{2}(-[a-z]{2})?\.html$/, "").replace(/\.html$/, "");
  return `${site}${path}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);
}

/**
 * A name for a place whose page the link reader could not read (Booking.com
 * refuses it), taken from the link itself, so the friend never has to type
 * one (owner, 16 Dec 2026: "when i added a booking link why is it forcing me
 * to add a name?"). The last readable part of the path becomes words; with
 * none, the site's name.
 * Inputs: url — the pasted link.
 * Output: a name, never empty.
 * Examples (stay.test.ts):
 *   booking.com/hotel/th/the-coast-resort-koh-phangan.en-gb.html → "The Coast Resort Koh Phangan"
 *   agoda.com/sea-breeze-villa/hotel/bali-id.html                 → "Sea Breeze Villa"
 *   vrbo.com/1234567                                              → "Vrbo stay"
 */
export function nameFromLink(url: URL): string {
  const host = url.hostname.replace(/^www\./, "");
  const parts = url.pathname.split("/").filter(Boolean).map((part) => decodeURIComponent(part).replace(/\.(en-[a-z]{2}\.)?html?$/i, "").replace(/\.[a-z]{2}(-[a-z]{2})?$/i, ""));
  const skip = new Set(["hotel", "hotels", "rooms", "room", "property", "stay", "h", "ho", "p"]);
  const words = (part: string) => part.split(/[-_+]+/).filter((word) => word && !/^\d+$/.test(word) && !/^[a-z]{2}$/i.test(word));
  const pick = host.startsWith("agoda.") ? parts[0] : [...parts].reverse().find((part) => !skip.has(part.toLowerCase()) && words(part).length >= 2);
  const found = pick ? words(pick) : [];
  if (found.length >= 2) return found.map((word) => word[0].toUpperCase() + word.slice(1)).join(" ").slice(0, 120);
  const site = host.split(".")[0];
  return `${site[0].toUpperCase()}${site.slice(1)} stay`;
}

/** True for an address on Airbnb or its share domain abnb.me. */
export function isAirbnb(url: URL): boolean {
  const host = url.hostname.replace(/^(www|m)\./, "");
  return /^airbnb\.[a-z.]+$/.test(host) || host === "abnb.me";
}

/** A real calendar day as "YYYY-MM-DD" in the years the database takes (20xx). */
const isDay = (text: string | null): text is string => {
  if (!text || !/^20\d\d-\d\d-\d\d$/.test(text)) return false;
  const day = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === text;
};

/** A whole number from a link's query, or undefined. */
const count = (text: string | null) => (text !== null && /^\d{1,3}$/.test(text) ? Number(text) : undefined);

/**
 * The nights and the number of guests an Airbnb link carries, so the Add a
 * place sheet fills them in when a friend pastes the link (owner, 1 Dec
 * 2026: "it should auto have the number of rooms, quests, and data,
 * popilated"). They stay editable before saving.
 *
 * Inputs: url — a pasted link that listingLink() accepted.
 * Output: { from?, to?, guests? }. from and to come from check_in and
 *   check_out: both when both are real days and check-out is after
 *   check-in, from alone when only check-in is good, nothing when the days
 *   are reversed or not days. guests is "guests", else adults plus children
 *   (infants and pets do not count), from 1 to 50. Any other site's link
 *   gives {}.
 * Examples (tests in stay.test.ts):
 *   …/rooms/1?check_in=2027-02-15&check_out=2027-02-22&guests=5&adults=5 → { from: "2027-02-15", to: "2027-02-22", guests: 5 }
 *   …/rooms/1?check_in=2027-02-22&check_out=2027-02-15&adults=2&children=1 → { guests: 3 }   (reversed days are dropped)
 *   https://www.booking.com/hotel/th/x.html?checkin=2027-02-15 → {}
 */
export function datesAndGuests(url: URL): { from?: string; to?: string; guests?: number } {
  if (!isAirbnb(url)) return {};
  const query = url.searchParams;
  const checkIn = query.get("check_in");
  const checkOut = query.get("check_out");
  const found: { from?: string; to?: string; guests?: number } = {};
  if (isDay(checkIn) && isDay(checkOut)) {
    if (checkIn < checkOut) Object.assign(found, { from: checkIn, to: checkOut });
  } else if (isDay(checkIn)) found.from = checkIn;
  const adults = count(query.get("adults"));
  const children = count(query.get("children"));
  const guests = count(query.get("guests")) ?? (adults !== undefined || children !== undefined ? (adults ?? 0) + (children ?? 0) : undefined);
  if (guests !== undefined && guests >= 1 && guests <= 50) found.guests = guests;
  return found;
}

/** "1 bed", "4 beds". */
const counted = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * The first line under a stay card's name: the friend's nights, which the
 * group decides on first (design exception 62).
 *
 * Inputs: option — the stay; from and to are "YYYY-MM-DD", to never before from.
 * Output: "15–22 Feb · 7 nights"; "from 15 Feb" with no check-out; null with no dates.
 * Examples (tests in stay.test.ts):
 *   { from: "2027-02-15", to: "2027-02-22" } → "15–22 Feb · 7 nights"
 *   { from: "2027-02-15" }                   → "from 15 Feb"
 *   { from: "2027-02-14", to: "2027-02-15" } → "14–15 Feb · 1 night"
 */
export function stayWhen(option: Pick<StayOption, "from" | "to">): string | null {
  if (!option.from) return null;
  return option.to ? `${dayRange(option.from, option.to)} · ${counted(nights(option.from, option.to), "night")}` : `from ${dayMonth(option.from)}`;
}

/** The highest price a stay may hold, in whole US dollars; database.rules.json holds the same limit. */
const MAX_PRICE = 1_000_000;

/**
 * Reads the price a friend types for a whole stay, in US dollars. Airbnb's
 * page holds no price until the browser asks its booking API, which the
 * reader does not call, so the friend types it (design exception 62).
 *
 * Inputs: text — what the friend typed in "Price for the stay (optional)".
 * Output: undefined for an empty field (no price); the total in whole
 *   dollars, rounded, from 1 to 1,000,000; or null for anything else, which
 *   the sheet answers with "Type the total in dollars, like 2140" and no save.
 * Examples (tests in stay.test.ts):
 *   "2140" → 2140;  "$2,140" → 2140;  "2,140.50" → 2141
 *   ""     → undefined
 *   "2140 USD", "0", "21,40" → null
 */
export function readPrice(text: string): number | null | undefined {
  const typed = text.trim();
  if (typed === "") return undefined;
  const found = typed.match(/^\$?\s?(\d{1,3}(?:,\d{3})+|\d{1,7})(\.\d{1,2})?$/);
  if (!found) return null;
  const price = Math.round(Number(found[1].replace(/,/g, "") + (found[2] ?? "")));
  return price >= 1 && price <= MAX_PRICE ? price : null;
}

/** "$2,140": whole US dollars with thousands commas. */
const dollars = (amount: number) => `$${Math.round(amount).toLocaleString("en-US")}`;

/** A part of a figure line with its words kept together: "$306 a night" never splits across two lines. */
const whole = (part: string) => part.replace(/ /g, "\u00a0");

/** "1 person", "5 people": how many split a stay, its guests (design exception 75). */
export const peopleWord = (n: number) => (n === 1 ? "1 person" : `${n} people`);

/** What each person pays: the total over the people splitting it, rounded up to a whole dollar so the shares cover the total. */
const share = (price: number, people: number) => whole(`${dollars(Math.ceil(price / people))} each`);

/**
 * The price of a stay as its parts, so each screen can rank them: what
 * each guest pays, which a group compares first, then the total and a
 * night (design exception 62; Few, comparative units).
 *
 * Inputs: option — the stay; price is the total in whole dollars.
 * Output: { each, total, night }, each part in whole dollars with its
 *   words kept together: each needs the guests and is rounded up (design
 *   exception 75), night needs both dates, else they are null; null with no price.
 * Examples (tests in stay.test.ts):
 *   { price: 2140, from: "2027-02-15", to: "2027-02-22", guests: 5 } → { each: "$428 each", total: "$2,140 total", night: "$306 a night" }
 *   { price: 2140 }                                                  → { each: null, total: "$2,140 total", night: null }
 */
export function priceParts(option: Pick<StayOption, "price" | "from" | "to" | "guests">): { each: string | null; total: string; night: string | null } | null {
  if (!option.price) return null;
  const night = option.from && option.to ? nights(option.from, option.to) : 0;
  return {
    each: option.guests ? share(option.price, option.guests) : null,
    total: whole(`${dollars(option.price)} total`),
    night: night > 0 ? whole(`${dollars(option.price / night)} a night`) : null,
  };
}

/**
 * A stay card's key line as its parts: the price, how many people split
 * it, and each one's share (design exception 75; owner, 14 Dec 2026: "the
 * number of people splitting needs to be highlighted it cant be hidden").
 * The people are the stay's guests.
 *
 * Inputs: option — the stay.
 * Output: { price, people, each }. price is "$3,429" when a share follows
 *   it and "$3,429 total" when it stands alone, null with no price; people
 *   is "5 people" ("1 person"), null with no guests, which the card answers
 *   with "People?" or "People not set"; each is the share rounded up to a
 *   whole dollar, so the shares cover the price, null without both.
 * Examples (tests in stay.test.ts):
 *   { price: 3429, guests: 5 } → { price: "$3,429", people: "5 people", each: "$686 each" }
 *   { price: 2140, guests: 3 } → each "$714 each"   (713.33 rounds up)
 *   { price: 3429 }            → { price: "$3,429 total", people: null, each: null }
 *   { guests: 1 }              → { price: null, people: "1 person", each: null }
 */
export function splitParts(option: Pick<StayOption, "price" | "guests">): { price: string | null; people: string | null; each: string | null } {
  const both = Boolean(option.price && option.guests);
  return {
    price: option.price ? whole(both ? dollars(option.price) : `${dollars(option.price)} total`) : null,
    people: option.guests ? whole(peopleWord(option.guests)) : null,
    each: both ? share(option.price!, option.guests!) : null,
  };
}

/**
 * The price as one line, for the map's stay card (design exception 62),
 * with the people who split it before their share (design exception 75).
 *
 * Inputs: option — the stay.
 * Output: "$2,140 total · $306 a night · 5 people · $428 each", with only the parts
 *   priceParts can work out; null with no price.
 * Examples (tests in stay.test.ts):
 *   { price: 2140, from: "2027-02-15", to: "2027-02-22", guests: 5 } → "$2,140 total · $306 a night · 5 people · $428 each"
 *   { price: 2140, from: "2027-02-15" }                              → "$2,140 total"
 */
export function priceLine(option: Pick<StayOption, "price" | "from" | "to" | "guests">): string | null {
  const parts = priceParts(option);
  const people = option.guests ? whole(peopleWord(option.guests)) : null;
  return parts && [parts.total, parts.night, parts.each && people, parts.each].filter(Boolean).join(" · ");
}

/**
 * The prices a stay had before, newest first, so the sheet can say each
 * one and the card the last (design exception 72; owner, 13 Dec 2026: "we
 * def shoudl know if a listing is changing the price").
 *
 * Inputs: option — the stay; priceWas holds one entry per change of price.
 * Output: the entries, newest first; [] when the price never changed.
 * Examples (tests in stay.test.ts):
 *   { priceWas: { a: { price: 3000, at: 1, by: "ka" }, b: { price: 3429, at: 2, by: "dom" } } } → [3429's entry, 3000's entry]
 *   {} → []
 */
export function pricesBefore(option: Pick<StayOption, "priceWas">): PriceWas[] {
  return Object.values(option.priceWas ?? {}).sort((a, b) => b.at - a.at);
}

/**
 * One line of a stay's price history on the stay sheet: what it cost, when
 * that changed, and who changed it (design exception 72).
 *
 * Inputs: entry — one of pricesBefore(); who — the changer's initials, as
 *   "Added by DO" names the adder.
 * Output: "Was $3,429 · changed 13 Dec by DO"; "Was no price · …" when the
 *   change added the first price. The day is this device's.
 * Examples (tests in stay.test.ts):
 *   { price: 3429, at: noon on 13 Dec 2026 }, "DO" → "Was $3,429 · changed 13 Dec by DO"
 *   { at: noon on 13 Dec 2026 }, "KA"              → "Was no price · changed 13 Dec by KA"
 */
export function priceWasLine(entry: PriceWas, who: string): string {
  return `Was ${entry.price ? dollars(entry.price) : "no price"} · changed ${dayOf(entry.at)} by ${who}`;
}

/** "13 Dec": the day of a moment, on this device's clock. */
function dayOf(at: number): string {
  const day = new Date(at);
  return dayMonth(`${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`);
}

/**
 * The stay sheet's line for a stay a friend marked "Unavailable": a
 * friend's report about the listing's nights, not a check by the app, so it
 * says whose and when (design exception 72; owner, 13 Dec 2026: "we should
 * also be able to say if its unvavialble").
 *
 * Inputs: option — the stay, for its nights; at — when it was marked;
 *   who — the marker's initials.
 * Output: "Unavailable for 17–22 Feb · marked 13 Dec by DO"; without both
 *   days, "Unavailable · marked 13 Dec by DO".
 * Examples (tests in stay.test.ts):
 *   17–22 Feb, marked at noon on 13 Dec 2026 by DO → "Unavailable for 17–22 Feb · marked 13 Dec by DO"
 *   no nights                                      → "Unavailable · marked 13 Dec by DO"
 */
export function unavailableLine(option: Pick<StayOption, "from" | "to">, at: number, who: string): string {
  const nightsOf = option.from && option.to ? ` for ${dayRange(option.from, option.to)}` : "";
  return `Unavailable${nightsOf} · marked ${dayOf(at)} by ${who}`;
}

/**
 * The quiet hint beside a card's price: the price before the last change,
 * so the crew sees a change without opening the stay (design exception 72).
 *
 * Inputs: option — the stay.
 * Output: "was $3,429"; null when the price never changed, or the last
 *   change gave the stay its first price.
 * Examples (tests in stay.test.ts):
 *   price 3600, last entry 3429 → "was $3,429"
 *   price 3600, last entry with no price → null
 */
export function priceWasHint(option: Pick<StayOption, "priceWas">): string | null {
  const last = pricesBefore(option)[0];
  return last?.price ? whole(`was ${dollars(last.price)}`) : null;
}

/** What an edit may change on a stay (design exception 72): the link, the adder and the time stay as they were. */
export type StayEdit = Pick<StayOption, "name" | "area" | "city" | "destination" | "from" | "to" | "guests" | "price">;

/**
 * The fields an edit changes, as the write sends them, one path each, so
 * a field nobody touched never overwrites a friend's change made meanwhile
 * (design exception 72). The nights go as a pair: the rules hold a
 * check-out only with its check-in.
 *
 * Inputs: before — the stay as the edit sheet opened on it; after — the
 *   sheet's fields as saved, an optional one absent when empty.
 * Output: field → new value, null for a field cleared; {} when nothing changed.
 * Examples (tests in stay.test.ts):
 *   { name: "Villa", price: 3429 } → { name: "Villa B", price: 3600 }  gives { name: "Villa B", price: 3600 }
 *   only the check-out moved, 22 → 23 Feb  gives { from: "2027-02-15", to: "2027-02-23" }
 *   the price cleared                       gives { price: null }
 */
export function stayChanges(before: StayEdit, after: StayEdit): Partial<Record<keyof StayEdit, string | number | null>> {
  const changes: Partial<Record<keyof StayEdit, string | number | null>> = {};
  for (const field of ["name", "area", "city", "destination", "guests", "price"] as const) {
    if ((before[field] ?? null) !== (after[field] ?? null)) changes[field] = after[field] ?? null;
  }
  if ((before.from ?? null) !== (after.from ?? null) || (before.to ?? null) !== (after.to ?? null)) {
    changes.from = after.from ?? null;
    changes.to = after.to ?? null;
  }
  return changes;
}

/**
 * The room line of a stay card: how many people split it (design
 * exception 75), then the rooms (design exception 62). The guests are the
 * group's number; "sleeps" is the listing's limit, so it shows only when
 * the friend gave no guests, as it did before the rooms were read.
 *
 * Inputs: option — the stay, or the part of it the sheet knows so far.
 * Output: "5 people · 4 bedrooms · 4 beds · 3 baths", with only the parts
 *   the stay has; "" when it has none. Inside each part the space is a
 *   no-break space, so a wrapped line never splits "4 bedrooms".
 * Examples (tests in stay.test.ts):
 *   { guests: 5, sleeps: 8, bedrooms: 4, beds: 4, baths: 3 } → "5 people · 4 bedrooms · 4 beds · 3 baths"   (sleeps goes)
 *   { sleeps: 10 }                                          → "sleeps 10"   (a stay added before exception 62)
 *   { bedrooms: 1, beds: 1, baths: 1.5 }                    → "1 bedroom · 1 bed · 1.5 baths"
 */
export function roomLine(option: Pick<StayOption, "bedrooms" | "beds" | "baths" | "sleeps" | "guests">): string {
  return [
    option.guests ? peopleWord(option.guests) : option.sleeps ? `sleeps ${option.sleeps}` : null,
    option.bedrooms ? counted(option.bedrooms, "bedroom") : null,
    option.beds ? counted(option.beds, "bed") : null,
    option.baths ? counted(option.baths, "bath") : null,
  ]
    .filter((part): part is string => part !== null)
    .map(whole)
    .join(" · ");
}

/**
 * The two parts of a stay's rating, so the stay card can make the number
 * of reviews its link and keep the stars as plain words (design exception 62).
 *
 * Inputs: option — the stay.
 * Output: stars, "★ 4.88" ("★ 5.0" for a whole number) or "New" for a
 *   listing too new for a rating; reviews, "26 reviews" or "1 review"; each
 *   null when the stay does not have it.
 * Examples (tests through ratingLine in stay.test.ts):
 *   { rating: 4.88, reviewCount: 26 } → { stars: "★ 4.88", reviews: "26 reviews" }
 *   { isNew: true }                   → { stars: "New", reviews: null }
 */
export function ratingParts(option: Pick<StayOption, "rating" | "reviewCount" | "isNew">): { stars: string | null; reviews: string | null } {
  const stars = option.rating !== undefined ? `★ ${Number.isInteger(option.rating) ? option.rating.toFixed(1) : option.rating}` : option.isNew ? "New" : null;
  return { stars, reviews: option.reviewCount ? counted(option.reviewCount, "review") : null };
}

/**
 * The rating as one line of words, for the map's stay card and the Add a
 * place sheet (design exception 62).
 *
 * Inputs: option — the stay.
 * Output: "★ 4.88 · 26 reviews"; "New" for a listing too new for a rating;
 *   "26 reviews" when only the count is known; null when the stay has
 *   neither (a Booking.com hotel, a stay added before exception 62).
 * Examples (tests in stay.test.ts):
 *   { rating: 4.88, reviewCount: 26 } → "★ 4.88 · 26 reviews"
 *   { rating: 5, reviewCount: 1 }     → "★ 5.0 · 1 review"
 *   { isNew: true }                   → "New"
 */
export function ratingLine(option: Pick<StayOption, "rating" | "reviewCount" | "isNew">): string | null {
  const { stars, reviews } = ratingParts(option);
  return [stars, reviews].filter(Boolean).join(" · ") || null;
}

/**
 * Where "26 reviews" in the stay sheet goes: the listing's reviews, for the
 * friend to read. An Airbnb room opens its /reviews page with no dates,
 * guests or share parameters. Airbnb's robots.txt shuts that page to
 * robots; it governs the link reader, which never opens it, not a person's
 * own link. Any other listing opens as it was pasted.
 *
 * Inputs: url — the stay's listing address.
 * Output: "https://<host>/rooms/<id>/reviews" for an Airbnb room; the
 *   address itself for an abnb.me share link or another site's https
 *   listing; null for anything that is not https.
 * Examples (tests in stay.test.ts):
 *   https://www.airbnb.com/rooms/16447?unique_share_id=x&viralityEntryPoint=1&s=76 → "https://www.airbnb.com/rooms/16447/reviews"
 *   https://www.booking.com/hotel/th/x.html → the same address
 */
export function reviewsPage(url: string): string | null {
  let address: URL;
  try {
    address = new URL(url);
  } catch {
    return null;
  }
  if (address.protocol !== "https:") return null;
  const room = isAirbnb(address) ? address.pathname.match(/^\/rooms\/(?:plus\/)?\d{1,25}(?=\/|$)/)?.[0] : undefined;
  return room ? `https://${address.hostname}${room}/reviews` : address.href;
}

/**
 * The words the Feed's "stay-added" line keeps, written with the stay so
 * the line still reads after the stay changes or goes: where it is, its
 * name in full, its nights and its price per guest (design exception 62;
 * owner, 1 Dec 2026: "if i add a airbbd it best be included in the feed").
 * The Activity list reads a text that starts "a stay in " as this shape
 * (features/activity/lib/lines.ts); an older line holds the name alone.
 *
 * Inputs: option — the stay as it is added.
 * Output: "a stay in Kuta: <name> · 15–22 Feb · $428 each"; the nights and
 *   the price are left out when the stay has none, and the price is the
 *   total when it has no guests.
 * Examples (tests in stay.test.ts):
 *   the Kuta stay with dates, 5 guests and $2,140 → "a stay in Kuta: Luxury 4BR Tropical Oasis Huge Pool walk to Beach · 15–22 Feb · $428 each"
 *   { area: "Uluwatu", name: "Cliffside villa" }  → "a stay in Uluwatu: Cliffside villa"
 */
export function stayLineText(option: Pick<StayOption, "area" | "name" | "from" | "to" | "price" | "guests">): string {
  const nightsOf = option.from ? (option.to ? dayRange(option.from, option.to) : `from ${dayMonth(option.from)}`) : null;
  const price = priceParts(option);
  return [`a stay in ${option.area}: ${option.name}`, nightsOf, price && (price.each ?? price.total).replace(/\u00a0/g, " ")].filter(Boolean).join(" · ");
}
/**
 * The pictures a stay card steps through: photoUrl first, as before
 * exception 62, then the listing's other pictures, once each, six at most.
 *
 * Inputs: option — the stay; photos may come back from the database as a list or a map.
 * Output: the addresses, in order; [] when the stay has none (the card shows the area's scenery).
 * Examples (tests in stay.test.ts):
 *   { photoUrl: "https://a0.muscache.com/1", photos: ["https://a0.muscache.com/1", "https://a0.muscache.com/2"] } → ["…/1", "…/2"]
 *   {} → []
 */
export function stayPhotos(option: Pick<StayOption, "photoUrl" | "photos">): string[] {
  const more = option.photos ? Object.values(option.photos) : [];
  return [...new Set([option.photoUrl, ...more].filter((photo): photo is string => typeof photo === "string" && photo !== ""))].slice(0, 6);
}

/**
 * The city a pasted listing is in, from the area the link reader read on
 * its page ("Kuta"), so a friend no longer picks the city first (design
 * exception 65: "You don't know which city or country until we input a
 * airbnb then it auto organizes"). The trip's own areas decide first; then
 * the city of a stay already listed in that area; then a destination or a
 * listed city that has the area's name ("Koh Phangan").
 *
 * Inputs: area — what the reader found, or nothing; areas — the trip's
 *   areas with their destination; destinations — the trip's, id and name;
 *   known — each listed stay's area and city (placedStays' city).
 * Output: the city's name, or null when nothing names it; the friend then
 *   picks or types it, as when the reader fails.
 * Examples (tests in stay.test.ts):
 *   "Seminyak", a Bali area of the trip       → "Bali"
 *   "Sukhumvit", where a Bangkok stay is      → "Bangkok"
 *   "koh phangan", a destination's own name   → "Koh Phangan"
 *   "Khlong Toei", known nowhere              → null
 */
export function cityOfArea(
  area: string | undefined,
  { areas, destinations, known }: { areas: Area[]; destinations: Array<{ id: string; name: string }>; known: Array<{ area: string; city: string }> },
): string | null {
  if (!area?.trim()) return null;
  const key = idFromName(area);
  const tripArea = areas.find((candidate) => idFromName(candidate.name) === key);
  const ofArea = tripArea && destinations.find((place) => place.id === tripArea.destination)?.name;
  const listed = known.find((stay) => idFromName(stay.area) === key)?.city;
  const named = [...destinations.map((place) => place.name), ...known.map((stay) => stay.city)].find((city) => idFromName(city) === key);
  return ofArea ?? listed ?? named ?? null;
}
