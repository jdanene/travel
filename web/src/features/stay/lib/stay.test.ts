import { describe, expect, it } from "vitest";
import { cityOfArea, datesAndGuests, nameFromLink, priceLine, pricesBefore, priceWasHint, priceWasLine, ratingLine, readPrice, reviewsPage, roomLine, splitParts, stayChanges, stayId, stayLineText, stayPhotos, stayWhen, unavailableLine } from "./stay";

// The header examples of stayId: the typical case and the surprising one.
describe("stayId", () => {
  it("drops the query string", () => {
    expect(stayId("https://www.airbnb.com/rooms/12345?check_in=2027-02-13&adults=8")).toBe("airbnb-rooms-12345");
  });

  it("gives one id for the same listing on a country domain", () => {
    expect(stayId("https://www.airbnb.co.uk/rooms/12345")).toBe(stayId("https://airbnb.com/rooms/12345"));
  });
});

const ROOM = "https://www.airbnb.com/rooms/1644721404154005153";

describe("datesAndGuests", () => {
  it("reads the nights and the guests of a pasted Airbnb link", () => {
    const pasted = `${ROOM}?unique_share_id=x&viralityEntryPoint=1&s=76&check_in=2027-02-15&check_out=2027-02-22&guests=5&adults=5`;
    expect(datesAndGuests(new URL(pasted))).toEqual({ from: "2027-02-15", to: "2027-02-22", guests: 5 });
  });
  it("drops reversed days, counts adults and children, and reads nothing from another site", () => {
    expect(datesAndGuests(new URL(`${ROOM}?check_in=2027-02-22&check_out=2027-02-15&adults=2&children=1&infants=1`))).toEqual({ guests: 3 });
    expect(datesAndGuests(new URL(`${ROOM}?check_in=2027-13-01&check_out=2027-02-30`))).toEqual({});
    expect(datesAndGuests(new URL("https://www.booking.com/hotel/th/x.html?checkin=2027-02-15&group_adults=4"))).toEqual({});
  });
});

describe("stayWhen", () => {
  it("gives the nights first, and the check-in alone without a check-out", () => {
    expect(stayWhen({ from: "2027-02-15", to: "2027-02-22" })).toBe("15–22 Feb · 7 nights");
    expect(stayWhen({ from: "2027-02-15" })).toBe("from 15 Feb");
  });
});

describe("readPrice", () => {
  it("reads a total typed with or without $ and commas, to whole dollars", () => {
    expect(["2140", "$2,140", "2,140.50"].map(readPrice)).toEqual([2140, 2140, 2141]);
    expect(readPrice("")).toBeUndefined();
  });
  it("refuses words, nothing and a misplaced comma", () => {
    expect(["2140 USD", "0", "21,40"].map(readPrice)).toEqual([null, null, null]);
  });
});

describe("priceLine", () => {
  // Each part keeps its no-break spaces; the examples read with plain spaces.
  const words = (line: string | null) => line?.replace(/\u00a0/g, " ");
  it("gives the total, a night and each", () => {
    expect(words(priceLine({ price: 2140, from: "2027-02-15", to: "2027-02-22", guests: 5 }))).toBe("$2,140 total · $306 a night · 5 people · $428 each");
  });
  it("leaves out what it cannot work out", () => {
    expect(words(priceLine({ price: 2140, from: "2027-02-15" }))).toBe("$2,140 total");
  });
});

describe("roomLine", () => {
  // Each part keeps its no-break space; the examples read with plain spaces.
  const words = (line: string) => line.replace(/\u00a0/g, " ");
  it("puts the people splitting it first and drops the listing's sleeps", () => {
    expect(words(roomLine({ guests: 5, sleeps: 8, bedrooms: 4, beds: 4, baths: 3 }))).toBe("5 people · 4 bedrooms · 4 beds · 3 baths");
  });
  it("keeps sleeps for a stay with no guests", () => {
    expect(words(roomLine({ sleeps: 10 }))).toBe("sleeps 10");
  });
});

describe("ratingLine", () => {
  it("shows the stars and the reviews", () => {
    expect(ratingLine({ rating: 4.88, reviewCount: 26 })).toBe("★ 4.88 · 26 reviews");
    expect(ratingLine({ rating: 5, reviewCount: 1 })).toBe("★ 5.0 · 1 review");
  });
  it("says New for a listing too new for a rating, and nothing for a stay without either", () => {
    expect(ratingLine({ isNew: true })).toBe("New");
    expect(ratingLine({})).toBeNull();
  });
});

describe("reviewsPage", () => {
  it("opens an Airbnb room's reviews without its share parameters", () => {
    expect(reviewsPage(`${ROOM}?unique_share_id=x&viralityEntryPoint=1&s=76`)).toBe(`${ROOM}/reviews`);
  });
  it("opens another site's listing as it was pasted", () => {
    expect(reviewsPage("https://www.booking.com/hotel/th/x.html")).toBe("https://www.booking.com/hotel/th/x.html");
  });
});

describe("stayLineText", () => {
  it("says where, the name in full, the nights and the price per guest", () => {
    const kuta = { area: "Kuta", name: "Luxury 4BR Tropical Oasis Huge Pool walk to Beach", from: "2027-02-15", to: "2027-02-22", guests: 5, price: 2140 };
    expect(stayLineText(kuta)).toBe("a stay in Kuta: Luxury 4BR Tropical Oasis Huge Pool walk to Beach · 15–22 Feb · $428 each");
  });
  it("leaves out what the stay does not have", () => {
    expect(stayLineText({ area: "Uluwatu", name: "Cliffside villa" })).toBe("a stay in Uluwatu: Cliffside villa");
  });
});

describe("stayPhotos", () => {
  it("puts photoUrl first and each picture once", () => {
    expect(stayPhotos({ photoUrl: "https://a0.muscache.com/1", photos: ["https://a0.muscache.com/1", "https://a0.muscache.com/2"] })).toEqual(["https://a0.muscache.com/1", "https://a0.muscache.com/2"]);
  });
  it("gives none for a stay without pictures", () => {
    expect(stayPhotos({})).toEqual([]);
  });
});

describe("cityOfArea", () => {
  const areas = [{ name: "Seminyak", destination: "bali", lat: 0, lng: 0 }];
  const destinations = [{ id: "bali", name: "Bali" }, { id: "kohPhangan", name: "Koh Phangan" }];
  const known = [{ area: "Sukhumvit", city: "Bangkok" }];

  it("finds the city of one of the trip's areas", () => {
    expect(cityOfArea("Seminyak", { areas, destinations, known })).toBe("Bali");
  });

  it("finds it through a listed stay, or a destination's own name, and gives null for an area known nowhere", () => {
    expect(cityOfArea("Sukhumvit", { areas, destinations, known })).toBe("Bangkok");
    expect(cityOfArea("koh phangan", { areas, destinations, known })).toBe("Koh Phangan");
    expect(cityOfArea("Khlong Toei", { areas, destinations, known })).toBeNull();
  });
});

// The header examples of the price history and of an edit's changes (design exception 72).
describe("price history", () => {
  const noon = new Date(2026, 11, 13, 12).getTime();
  const option = { priceWas: { a: { price: 3000, at: 1, by: "ka" }, b: { price: 3429, at: 2, by: "dom" } } };

  it("lists the old prices newest first, and hints the last one", () => {
    expect(pricesBefore(option).map((entry) => entry.price)).toEqual([3429, 3000]);
    expect(pricesBefore({})).toEqual([]);
    expect(priceWasHint(option)).toBe("was $3,429");
    expect(priceWasLine({ price: 3429, at: noon, by: "dom" }, "DO")).toBe("Was $3,429 · changed 13 Dec by DO");
  });
  it("gives no hint when the last change gave the stay its first price", () => {
    expect(priceWasHint({ priceWas: { a: { at: 1, by: "ka" } } })).toBeNull();
    expect(priceWasLine({ at: noon, by: "ka" }, "KA")).toBe("Was no price · changed 13 Dec by KA");
  });
});

describe("unavailableLine", () => {
  const noon = new Date(2026, 11, 13, 12).getTime();
  it("says the nights, when and who", () => {
    expect(unavailableLine({ from: "2027-02-17", to: "2027-02-22" }, noon, "DO")).toBe("Unavailable for 17–22 Feb · marked 13 Dec by DO");
  });
  it("leaves the nights out when the stay has none", () => {
    expect(unavailableLine({}, noon, "DO")).toBe("Unavailable · marked 13 Dec by DO");
  });
});

describe("stayChanges", () => {
  const before = { name: "Villa", area: "Kuta", price: 3429, from: "2027-02-15", to: "2027-02-22" };

  it("gives only the fields that changed, a cleared one as null", () => {
    expect(stayChanges(before, { ...before, name: "Villa B", price: 3600 })).toEqual({ name: "Villa B", price: 3600 });
    expect(stayChanges(before, { ...before, price: undefined })).toEqual({ price: null });
    expect(stayChanges(before, before)).toEqual({});
  });
  it("sends the nights as a pair when one day moved", () => {
    expect(stayChanges(before, { ...before, to: "2027-02-23" })).toEqual({ from: "2027-02-15", to: "2027-02-23" });
  });
});

describe("splitParts", () => {
  // Each part keeps its no-break spaces; the examples read with plain spaces.
  const words = (parts: Record<string, string | null>) => Object.fromEntries(Object.entries(parts).map(([key, part]) => [key, part?.replace(/ /g, " ") ?? null]));
  it("gives the price, the people and each share", () => {
    expect(words(splitParts({ price: 3429, guests: 5 }))).toEqual({ price: "$3,429", people: "5 people", each: "$686 each" });
  });
  it("rounds a share up, so the shares cover the price", () => {
    expect(words(splitParts({ price: 2140, guests: 3 })).each).toBe("$714 each");
  });
  it("says total with no people, and the people with no price", () => {
    expect(words(splitParts({ price: 3429 }))).toEqual({ price: "$3,429 total", people: null, each: null });
    expect(words(splitParts({ guests: 1 }))).toEqual({ price: null, people: "1 person", each: null });
  });
});

describe("nameFromLink", () => {
  it("names a place from its link", () => {
    expect(nameFromLink(new URL("https://www.booking.com/hotel/th/the-coast-resort-koh-phangan.en-gb.html?aid=1"))).toBe("The Coast Resort Koh Phangan");
    expect(nameFromLink(new URL("https://www.agoda.com/sea-breeze-villa/hotel/bali-id.html"))).toBe("Sea Breeze Villa");
    expect(nameFromLink(new URL("https://www.vrbo.com/1234567"))).toBe("Vrbo stay");
  });
});
