import { describe, expect, it } from "vitest";
import { readRoute, readShortCode } from "./route";

// The header examples of readRoute().
describe("readRoute", () => {
  it("opens the trip page", () => {
    expect(readRoute("/trip/abc")).toEqual({ page: "trip", tripId: "abc" });
  });

  it("opens every event, with a trailing slash", () => {
    expect(readRoute("/trip/abc/events/")).toEqual({ page: "events", tripId: "abc" });
  });

  it("opens one event", () => {
    expect(readRoute("/trip/abc/events/bali_2027-02-13_savaya_peggy-gou")).toEqual({
      page: "event",
      tripId: "abc",
      showId: "bali_2027-02-13_savaya_peggy-gou",
    });
  });

  it("opens nothing for an event id that does not decode", () => {
    expect(readRoute("/trip/abc/events/%E0%A4%A")).toBeNull();
  });

  it("opens every event when words were glued on after a space", () => {
    expect(readRoute("/trip/abc/events%20Bali%20%C2%B7%20Koh%20Phangan")).toEqual({ page: "events", tripId: "abc" });
  });

  it("opens one poll", () => {
    expect(readRoute("/trip/abc/polls/-P7mYj")).toEqual({ page: "poll", tripId: "abc", pollId: "-P7mYj" });
  });

  it("opens nothing for every poll", () => {
    expect(readRoute("/trip/abc/polls")).toBeNull();
  });

  it("opens nothing for a trip id with other characters", () => {
    expect(readRoute("/trip/a%2Fb")).toBeNull();
  });
});

describe("readShortCode", () => {
  it("reads a short link's code and nothing else", () => {
    expect(readShortCode("/t/ab3de")).toBe("ab3de");
    expect(readShortCode("/t/ab3de/")).toBe("ab3de");
    expect(readShortCode("/trip/abc")).toBeNull();
    expect(readShortCode("/t/a.b")).toBeNull();
  });
});
