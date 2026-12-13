import { describe, expect, it } from "vitest";
import { areaHits, matchRank, nearestDestination, orderHits, placeHits, searchBox } from "./placeSearch";

// The header examples of placeSearch.ts: each typical case and its surprising one.
const hit = (props: Record<string, unknown>, lng: number, lat: number) => ({ geometry: { coordinates: [lng, lat] }, properties: { osm_value: "bar", ...props } });

describe("placeHits", () => {
  it("keeps one Single Fin in Pecatu", () =>
    expect(
      placeHits({
        features: [
          hit({ name: "Single Fin", district: "Pecatu", country: "Indonesia" }, 115.0889, -8.815),
          hit({ name: "Single Fin", district: "Pecatu", country: "Indonesia" }, 115.0888, -8.8149),
        ],
      }),
    ).toEqual([{ name: "Single Fin", area: "Pecatu, Indonesia", lat: -8.815, lng: 115.0889 }]));

  it("names a nameless result by its address", () =>
    expect(placeHits({ features: [hit({ housenumber: "313", street: "Orchard Road", district: "Orchard", country: "Singapore" }, 103.838, 1.301)] })[0].name).toBe(
      "313 Orchard Road",
    ));
});

describe("matchRank", () => {
  it("ranks the same words first", () => expect(matchRank("Single Fin", "single fin")).toBe(0));
  it("ranks a name that starts with the words next", () => expect(matchRank("Single Fin Bali", "single f")).toBe(1));
  it("ranks words that start the name's words in any order", () => expect(matchRank("The Single Fin", "fin sing")).toBe(2));
  it("ranks a name without the words last", () => expect(matchRank("Starbucks", "313 orchard")).toBe(4));
});

describe("orderHits", () => {
  const bali = { lat: -8.45572, lng: 115.27043 };
  it("puts the Single Fin near Bali before the one in Australia", () =>
    expect(
      orderHits(
        [
          { name: "Single Fin", area: "Broulee, Australia", lat: -35.84, lng: 150.17 },
          { name: "Single Fin", area: "Pecatu, Indonesia", lat: -8.815, lng: 115.0889 },
        ],
        "single fin",
        [bali],
      ).map((one) => one.area),
    ).toEqual(["Pecatu, Indonesia", "Broulee, Australia"]));
});

describe("nearestDestination", () => {
  const trip = [
    { id: "bali", lat: -8.45572, lng: 115.27043 },
    { id: "kohPhangan", lat: 9.73495, lng: 100.03057 },
    { id: "phuket", lat: 7.97908, lng: 98.33552 },
    { id: "singapore", lat: 1.28992, lng: 103.85191 },
    { id: "kohSamui", lat: 9.50139, lng: 99.99562 },
    { id: "bangkok", lat: 13.75249, lng: 100.49351 },
    { id: "sydney", lat: -33.86984, lng: 151.20828 },
    { id: "melbourne", lat: -37.81425, lng: 144.96317 },
    { id: "perth", lat: -31.9559, lng: 115.86058 },
    { id: "brisbane", lat: -27.46896, lng: 153.0235 },
    { id: "hoChiMinhCity", lat: 10.77674, lng: 106.70325 },
    { id: "hanoi", lat: 21.02833, lng: 105.85404 },
    { id: "manila", lat: 14.59045, lng: 120.98036 },
  ];
  it("groups Canggu under Bali", () => expect(nearestDestination(trip, { lat: -8.65, lng: 115.13 })).toBe("bali"));
  it("groups Chaweng under Koh Samui, not Koh Phangan 25 km north", () => expect(nearestDestination(trip, { lat: 9.5215, lng: 100.05863 })).toBe("kohSamui"));
  it("groups AETHER in Silom under Bangkok", () => expect(nearestDestination(trip, { lat: 13.72832, lng: 100.53781 })).toBe("bangkok"));
  it("groups Chiang Mai, far from all thirteen, under Bangkok", () => expect(nearestDestination(trip, { lat: 18.79, lng: 98.99 })).toBe("bangkok"));
  it("groups APLUS Hanoi under Hanoi", () => expect(nearestDestination(trip, { lat: 21.04213, lng: 105.84817 })).toBe("hanoi"));
  it("groups Phnom Penh, in Cambodia, under Ho Chi Minh City", () => expect(nearestDestination(trip, { lat: 11.56, lng: 104.92 })).toBe("hoChiMinhCity"));
  it("groups Octopus, in Makati, under Manila", () => expect(nearestDestination(trip, { lat: 14.56443, lng: 121.03115 })).toBe("manila"));
  it("groups Boracay, far from all thirteen, under Manila", () => expect(nearestDestination(trip, { lat: 11.96, lng: 121.92 })).toBe("manila"));
  it("groups Ivy under Sydney", () => expect(nearestDestination(trip, { lat: -33.86632, lng: 151.20757 })).toBe("sydney"));
  it("groups Byron Bay, in Sydney's state, under Brisbane", () => expect(nearestDestination(trip, { lat: -28.64, lng: 153.61 })).toBe("brisbane"));
});

describe("searchBox", () => {
  it("keeps a small view, and cuts a large one to about Bali's size around its middle", () => {
    expect(searchBox([115.1, -8.8, 115.3, -8.6])).toEqual([115.1, -8.8, 115.3, -8.6]);
    expect(searchBox([-180, -85, 180, 85])).toEqual([-0.6, -0.6, 0.6, 0.6]);
  });
});

describe("areaHits", () => {
  const fall = (id: number, name?: string) => ({ geometry: { coordinates: [115.3, -8.5] }, properties: { osm_type: "N", osm_id: id, osm_key: "waterway", osm_value: "waterfall", ...(name ? { name } : {}), district: "Ubud" } });
  it("keeps a place two words found once, and names an unnamed one by what it is", () => {
    const hits = areaHits([{ features: [fall(1, "Leke Leke Waterfall")] }, { features: [fall(1, "Leke Leke Waterfall"), fall(2)] }]);
    expect(hits.map((hit) => [hit.name, hit.kind, hit.area])).toEqual([["Leke Leke Waterfall", "Waterfall", "Ubud"], ["Waterfall", "Waterfall", "Ubud"]]);
  });

  it("says a kind in words", () => {
    const gym = { geometry: { coordinates: [115.1, -8.7] }, properties: { osm_type: "W", osm_id: 9, osm_key: "leisure", osm_value: "fitness_centre", name: "Celebrity Fitness" } };
    expect(areaHits([{ features: [gym] }])[0].kind).toBe("Fitness centre");
  });
});
