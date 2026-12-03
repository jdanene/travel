import { describe, expect, it } from "vitest";
import { cachedTrip } from "./tripCache";

// The header examples of cachedTrip(), one test each.
const saved = (tripId: string) => JSON.stringify({ tripId, uid: "u1", trip: { info: {} } });

describe("cachedTrip", () => {
  it("draws from a copy of this trip, however old", () => {
    expect(cachedTrip(saved("abc"), "abc")?.uid).toBe("u1");
  });

  it("ignores a copy of another trip", () => {
    expect(cachedTrip(saved("xyz"), "abc")).toBeNull();
  });

  it("ignores no copy, and text that is not one", () => {
    expect(cachedTrip(null, "abc")).toBeNull();
    expect(cachedTrip("{oops", "abc")).toBeNull();
    expect(cachedTrip("null", "abc")).toBeNull();
  });
});
