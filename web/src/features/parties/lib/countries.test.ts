import { describe, expect, it } from "vitest";
import { countryChips, inCountry, pickCountry } from "./countries";

const destinations = {
  bali: { name: "Bali", country: "Indonesia" },
  kohPhangan: { name: "Koh Phangan", country: "Thailand" },
  phuket: { name: "Phuket", country: "Thailand" },
  singapore: { name: "Singapore", country: "Singapore" },
  kohSamui: { name: "Koh Samui", country: "Thailand" },
  bangkok: { name: "Bangkok", country: "Thailand" },
  old: { name: "Old" },
};

describe("countryChips", () => {
  it("lists each country once, in the order of the trip's destinations", () => {
    const listed = [{ destination: "phuket" }, { destination: "singapore" }, { destination: "bali" }, { destination: "kohPhangan" }, { destination: "kohSamui" }, { destination: "bangkok" }];
    expect(countryChips(destinations, listed)).toEqual(["Indonesia", "Thailand", "Singapore"]);
  });

  it("puts Australia where its first destination by id falls, before Singapore", () => {
    const byId = Object.fromEntries(
      Object.entries({ ...destinations, sydney: { name: "Sydney", country: "Australia" }, brisbane: { name: "Brisbane", country: "Australia" } }).sort(([a], [b]) => (a < b ? -1 : 1)),
    );
    const listed = Object.keys(byId).map((destination) => ({ destination }));
    expect(countryChips(byId, listed)).toEqual(["Indonesia", "Thailand", "Australia", "Singapore"]);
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
