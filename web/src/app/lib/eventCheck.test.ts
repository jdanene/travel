import { describe, expect, it } from "vitest";
import { CHECK_EVERY_MS, checkIsDue, newShows } from "./eventCheck";

// The header examples of checkIsDue() and newShows(), one test each.
const now = Date.UTC(2026, 10, 23, 12);

describe("checkIsDue", () => {
  it("is due with no last check, and 24 hours after the last, not 23", () => {
    expect(CHECK_EVERY_MS).toBe(24 * 3_600_000);
    expect(checkIsDue(undefined, now)).toBe(true);
    expect(checkIsDue(now - 24 * 3_600_000, now)).toBe(true);
    expect(checkIsDue(now - 23 * 3_600_000, now)).toBe(false);
  });

  it("is not due when the last check is ahead of this clock", () => {
    expect(checkIsDue(now + 30_000, now)).toBe(false);
  });
});

describe("newShows", () => {
  const trip = {
    info: { name: "Bali · Koh Phangan", season: { from: "2027-02-01", to: "2027-03-31" }, anchor: { name: "Full Moon Party", date: "2027-02-22" }, destinations: { bali: { name: "Bali" } } },
    parties: { shows: { "bali_2027-02-13_savaya_peggy-gou": { destination: "bali", venue: "Savaya", date: "2027-02-13", artist: "Peggy Gou", verified: true, source: "seed" as const, at: 1 } } },
  };
  const event = (date: string, artist: string) => ({ destination: "bali", venue: "Savaya", area: "Uluwatu", date, artist, link: `https://www.savaya.com/event-calendar/${date}` });

  it("adds an event the trip does not list, as a show nobody added", () => {
    expect(newShows([event("2027-02-28", "BEN BÖHMER")], trip, now)).toEqual({
      "bali_2027-02-28_savaya_ben-bohmer": { ...event("2027-02-28", "BEN BÖHMER"), verified: true, source: "check", at: now },
    });
  });

  it("adds nothing for a seeded show the club writes in capitals, nor for a day that does not exist", () => {
    expect(newShows([event("2027-02-13", "PEGGY GOU"), event("2027-02-30", "Nobody")], trip, now)).toEqual({});
  });

  it("adds nothing for a show listed, or found already, under another name", () => {
    const found = [event("2027-02-13", "Peggy Gou: GUDU"), event("2027-01-30", "HUGEL"), event("2027-01-30", "HUGEL - Make The Girls Dance"), event("2027-01-30", "BRUNELLO")];
    expect(Object.keys(newShows(found, trip, now))).toEqual(["bali_2027-01-30_savaya_hugel", "bali_2027-01-30_savaya_brunello"]);
  });

  it("never adds back a removed show, under its id or another name", () => {
    const removed = { "bali_2027-02-28_savaya_ben-bohmer": { destination: "bali", venue: "Savaya", date: "2027-02-28", artist: "BEN BÖHMER (open air)" } };
    expect(newShows([event("2027-02-28", "Ben Böhmer"), event("2027-02-28", "Ben Böhmer (live)")], { ...trip, parties: { ...trip.parties, removed } }, now)).toEqual({});
  });

  it("leaves out a weekly night on its other dates, listed or removed, and adds a guest that night", () => {
    const lastLight = { destination: "bali", venue: "Savaya", date: "2027-01-25", weekly: "mon" as const, artist: "Last Light" };
    const id = "bali_2027-01-25_savaya_last-light";
    const found = [event("2027-02-08", "LAST LIGHT"), event("2027-02-08", "ADAM TEN")];
    for (const parties of [{ shows: { [id]: { ...lastLight, verified: true, source: "seed" as const, at: 1 } } }, { removed: { [id]: lastLight } }]) {
      expect(Object.keys(newShows(found, { ...trip, parties }, now))).toEqual(["bali_2027-02-08_savaya_adam-ten"]);
    }
  });

  it("keeps an https picture as photoUrl and drops an http one", () => {
    const shows = newShows([{ ...event("2027-02-27", "ANTS"), image: "https://cdn.example/ants.webp" }, { ...event("2027-02-14", "BABY J"), image: "http://cdn.example/j.jpg" }], trip, now);
    expect(shows["bali_2027-02-27_savaya_ants"].photoUrl).toBe("https://cdn.example/ants.webp");
    expect(shows["bali_2027-02-14_savaya_baby-j"]).not.toHaveProperty("photoUrl");
  });

  it("copies a night's start and end, and drops a time in another shape", () => {
    const shows = newShows([{ ...event("2027-02-27", "ANTS"), startTime: "22:00", endTime: "04:00" }, { ...event("2027-02-14", "BABY J"), startTime: "10pm", endTime: "04:00" }], trip, now);
    expect(shows["bali_2027-02-27_savaya_ants"]).toMatchObject({ startTime: "22:00", endTime: "04:00" });
    expect(shows["bali_2027-02-14_savaya_baby-j"]).not.toHaveProperty("startTime");
    expect(shows["bali_2027-02-14_savaya_baby-j"]).not.toHaveProperty("endTime");
  });
});
