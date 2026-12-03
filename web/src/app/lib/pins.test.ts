import { describe, expect, it } from "vitest";
import { pins } from "./pins";

// The header examples of pins(), one test each.
const show = { destination: "bali", venue: "Savaya", date: "2027-02-13", artist: "Peggy Gou", verified: true, source: "seed" as const, at: 1 };
const venues = {
  savaya: { name: "Savaya", destination: "bali", lat: -8.84, lng: 115.1, line: "Club on the cliffs", big: true },
  klymax: { name: "Klymax", destination: "bali", lat: -8.7, lng: 115.17, big: true },
  "mrs-sippy": { name: "Mrs Sippy", destination: "bali", lat: -8.68, lng: 115.16 },
};
const areas = { uluwatu: { name: "Uluwatu", destination: "bali", lat: -8.83, lng: 115.09 } };
const villa = { destination: "bali", url: "https://www.airbnb.com/rooms/1", name: "Cliffside villa", area: "Uluwatu", addedBy: "ka", at: 1 };
const options = { o1: { from: "2027-02-13", to: "2027-02-23" } };

describe("pins", () => {
  it("pins every club, with its next show or nothing announced", () => {
    const found = pins({ places: { venues }, parties: { shows: { s1: show } }, info: { destinations: { bali: { name: "Bali" } } } } as never);
    expect(found.map((pin) => [pin.id, pin.line])).toEqual([
      ["venue:savaya", "Club on the cliffs · next show Sat 13 Feb"],
      ["venue:klymax", "Bali · nothing announced yet"],
      ["venue:mrs-sippy", "Bali · nothing announced yet"],
    ]);
  });

  it("pins a stay only once the dates are confirmed", () => {
    expect(pins({ dates: { options }, places: { areas }, stay: { options: { s1: villa } } })).toEqual([]);
    const settled = { options, confirmed: { optionId: "o1", by: "jd", at: 1 } };
    expect(pins({ dates: settled, places: { areas }, stay: { options: { s1: villa } } }).map((pin) => [pin.id, pin.lat])).toEqual([["stay:s1", -8.83]]);
  });

  it("gives a club its events with their tags, and a stay its nights and its listing", () => {
    const [savaya] = pins({ places: { venues }, parties: { shows: { s1: show }, showTags: { s1: { big: true } } } } as never);
    expect(savaya.events).toEqual([{ id: "s1", when: "Sat 13 Feb", name: "Peggy Gou", tags: ["big"] }]);
    const settled = { options, confirmed: { optionId: "o1", by: "jd", at: 1 } };
    const [stay] = pins({ dates: settled, places: { areas }, stay: { options: { s1: { ...villa, from: "2027-02-15", to: "2027-02-21", rating: 4.88, reviewCount: 26, price: 2140 } } } });
    expect([stay.when, stay.price?.replace(/\u00a0/g, " "), stay.link, stay.rating]).toEqual(["Mon 15 – Sun 21 Feb · 6 nights", "$2,140 total · $357 a night", "https://www.airbnb.com/rooms/1", "★ 4.88 · 26 reviews"]);
  });

  it("pins a friend's place with no event anywhere", () => {
    const custom = { p1: { name: "Sunset bar", kind: "food" as const, destination: "bali", lat: -8.8, lng: 115.1, addedBy: "ka", at: 1 } };
    const found = pins({ crew: { members: { ka: { name: "Kai Adams" } } }, places: { custom } } as never);
    expect(found.map((pin) => [pin.id, pin.line])).toEqual([["place:p1", "Food · added by KA"]]);
    const fall = { p2: { name: "Dope waterfall", kind: "other" as const, tag: "Waterfall", destination: "bali", lat: -8.5, lng: 115.3, addedBy: "ka", at: 2 } };
    const tagged = pins({ crew: { members: { ka: { name: "Kai Adams" } } }, places: { custom: { ...fall, p3: { ...fall.p2, tag: undefined } } } } as never);
    expect(tagged.map((pin) => pin.line)).toEqual(["Waterfall · added by KA", "Added by KA"]);
  });
});
