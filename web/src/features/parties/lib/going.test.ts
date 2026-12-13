import { describe, expect, it } from "vitest";
import type { Trip } from "../../../types/trip";
import { adderName, whoIsIn } from "./going";

// The header examples of going.ts, one test each.
const trip = {
  crew: { members: { do: { name: "Dee", reply: "in", at: 2 }, ka: { name: "Kat", reply: "in", at: 1 } } },
  parties: { in: { s1: { do: true, ka: true } } },
} as unknown as Trip;

describe("whoIsIn", () => {
  it("lists who is in, the first to join first", () => {
    expect(whoIsIn(trip, "s1", "do")).toEqual([{ id: "ka", name: "Kat" }, { id: "do", name: "Dee" }]);
  });

  it("shows no crew on the shared page", () => {
    expect(whoIsIn(trip, "s1", null)).toEqual([]);
  });
});

describe("adderName", () => {
  it("names the friend who added it", () => {
    expect(adderName(trip, { addedBy: "ka" }, "do")).toBe("Kat");
  });

  it("names nobody on the shared page", () => {
    expect(adderName(trip, { addedBy: "ka" }, null)).toBeUndefined();
  });
});
