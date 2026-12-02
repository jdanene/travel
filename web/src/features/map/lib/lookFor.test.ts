import { describe, expect, it } from "vitest";
import { readWant } from "./lookFor";

// The header examples of readWant(), one test each.
describe("readWant", () => {
  it("reads waterfalls however they are typed", () => {
    const want = readWant("water fall")!;
    expect([want.label, want.plural, want.ask, want.kinds]).toEqual(["Waterfall", "waterfalls", ["waterfall", "air terjun", "น้ำตก", "thác"], ["waterway:waterfall", "natural:waterfall"]]);
    expect(want.every).toEqual(want.kinds);
  });

  it("reads a cut of steak as steak places, among places to eat and drink", () => {
    const want = readWant("Ribeye")!;
    expect([want.label, want.plural, want.ask]).toEqual(["Food", "steak places", ["Ribeye", "steak", "grill", "bbq", "wagyu"]]);
    expect(want.kinds).toContain("amenity:restaurant");
    expect(want.every).toEqual([]);
  });

  it("reads a plural, and searches healing among every kind of place", () => {
    const want = readWant("healers")!;
    expect([want.label, want.ask.slice(0, 3), want.kinds]).toEqual(["Healer", ["healers", "healing", "reiki"], []]);
  });

  it("searches a word it does not know by name", () => {
    expect(readWant("Tegenungan")).toEqual({ label: "Tegenungan", plural: "places", ask: ["Tegenungan"], kinds: [], every: [], byName: true });
    expect(readWant("travel agent")!.byName).toBe(true);
    expect(readWant("  ")).toBeNull();
  });
});
