import { describe, expect, it } from "vitest";
import { byCountryThenCity, countryChips, groupByCountry, inCountry, pickCountry } from "./countries";

const destinations = {
  bali: { name: "Bali", country: "Indonesia" },
  kohPhangan: { name: "Koh Phangan", country: "Thailand" },
  phuket: { name: "Phuket", country: "Thailand" },
  singapore: { name: "Singapore", country: "Singapore" },
  kohSamui: { name: "Koh Samui", country: "Thailand" },
  bangkok: { name: "Bangkok", country: "Thailand" },
  old: { name: "Old" },
};

const australia = { brisbane: "Brisbane", melbourne: "Melbourne", perth: "Perth", sydney: "Sydney" };
const ten = {
  ...destinations,
  ...Object.fromEntries(Object.entries(australia).map(([id, name]) => [id, { name, country: "Australia" }])),
  hoChiMinhCity: { name: "Ho Chi Minh City", country: "Vietnam" },
  hanoi: { name: "Hanoi", country: "Vietnam" },
  manila: { name: "Manila", country: "Philippines" },
};

describe("byCountryThenCity", () => {
  it("sorts by country, then city, with Australia last", () => {
    const ids = Object.keys(ten).filter((id) => id !== "old").sort();
    expect(ids.sort(byCountryThenCity(ten))).toEqual([
      ...["bali", "manila", "singapore", "bangkok", "kohPhangan", "kohSamui", "phuket"],
      ...["hanoi", "hoChiMinhCity"],
      ...["brisbane", "melbourne", "perth", "sydney"],
    ]);
  });

  it("puts a place with no country, or one the trip lacks, just before Australia", () => {
    expect(["sydney", "old", "gone", "phuket"].sort(byCountryThenCity(ten))).toEqual(["phuket", "gone", "old", "sydney"]);
  });
});

describe("groupByCountry", () => {
  const list = (...ids: string[]) => groupByCountry(ten, ids.map((destination) => ({ destination }))).map(({ country, cities }) => [country, ...cities.map((city) => city.destination)]);

  it("puts each country's cities under it, in order", () => {
    expect(list("sydney", "phuket", "bali", "bangkok")).toEqual([["Indonesia", "bali"], ["Thailand", "bangkok", "phuket"], ["Australia", "sydney"]]);
  });

  it("keeps a place the trip lacks, in a group with no country", () => {
    expect(list("gone", "bali")).toEqual([["Indonesia", "bali"], [undefined, "gone"]]);
  });
});

describe("countryChips", () => {
  it("lists each country once, in the order of the Events list", () => {
    const listed = [{ destination: "phuket" }, { destination: "singapore" }, { destination: "bali" }, { destination: "kohPhangan" }, { destination: "kohSamui" }, { destination: "bangkok" }];
    expect(countryChips(destinations, listed)).toEqual(["Indonesia", "Singapore", "Thailand"]);
  });

  it("puts the Philippines between Indonesia and Singapore, Vietnam after Thailand, and Australia last", () => {
    const listed = Object.keys(ten).map((destination) => ({ destination }));
    expect(countryChips(ten, listed)).toEqual(["Indonesia", "Philippines", "Singapore", "Thailand", "Vietnam", "Australia"]);
  });

  it("makes no chip for a destination with no country or one the trip lacks", () => {
    expect(countryChips(destinations, [{ destination: "old" }, { destination: "gone" }, { destination: "bali" }])).toEqual(["Indonesia"]);
  });
});

describe("pickCountry", () => {
  it("keeps a stored country while it is a chip", () => {
    expect(pickCountry("Thailand", ["Indonesia", "Thailand"])).toBe("Thailand");
  });

  it("falls back to all when the country is gone, or is the only one", () => {
    expect(pickCountry("Australia", ["Indonesia", "Thailand"])).toBe("all");
    expect(pickCountry("Thailand", ["Thailand"])).toBe("all");
  });
});

describe("inCountry", () => {
  it("keeps a destination in the picked country and every one under all", () => {
    expect(inCountry("Thailand", destinations, "phuket")).toBe(true);
    expect(inCountry("Thailand", destinations, "gone")).toBe(false);
    expect(inCountry("all", destinations, "gone")).toBe(true);
  });
});
