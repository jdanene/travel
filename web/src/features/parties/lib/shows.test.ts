import { describe, expect, it } from "vitest";
import { sameShow, showId } from "./shows";

// The header examples of showId(), one test each.
describe("showId", () => {
  it("joins destination, date, venue and artist", () => {
    expect(showId({ destination: "bali", venue: "Savaya", date: "2027-02-13", artist: "Peggy Gou" })).toBe(
      "bali_2027-02-13_savaya_peggy-gou",
    );
  });

  it("ignores case and spaces, so two spellings of one party are one show", () => {
    expect(showId({ destination: "bali", venue: " SAVAYA ", date: "2027-02-13", artist: "peggy   gou" })).toBe(
      showId({ destination: "bali", venue: "Savaya", date: "2027-02-13", artist: "Peggy Gou" }),
    );
  });
});

// The header examples of sameShow(), at one venue on one date, each way round.
describe("sameShow", () => {
  const at = (artist: string, venue = "The Timber Yard", date = "2027-03-05") => ({ destination: "melbourne", venue, date, artist });
  const same = (one: string, other: string, venue?: string) => {
    const there = sameShow(at(one, venue), at(other, venue));
    expect(sameShow(at(other, venue), at(one, venue))).toBe(there);
    return there;
  };

  it("knows one act under a longer name, or the same words in another order", () => {
    expect(same("Gorgon City", "Gorgon City - Enter The Realm")).toBe(true);
    expect(same("Charlie Sparks: ELEKTRA", "Elektra presents Charlie Sparks (UK)")).toBe(true);
  });

  it("knows a name spelled apart, and one with a masked word", () => {
    expect(same("Fat Boy Slim", "Fatboy Slim: The Carriageworks Residency")).toBe(true);
    expect(same("Don't F*ck with Disco", "Don't F**k with Disco")).toBe(true);
  });

  it("keeps two acts of one night apart", () => {
    expect(same("HUGEL", "BRUNELLO")).toBe(false);
    expect(same("Ben Hemsley", "Ben Böhmer")).toBe(false);
    expect(same("Hot Dub On The Bay", "Hot Dub Time Machine")).toBe(false);
  });

  it("never matches by a short or generic name, or by the venue's own", () => {
    expect(same("Party", "Hugel Pool Party")).toBe(false);
    expect(same("DJ", "Live")).toBe(false);
    expect(same("Ben", "Ben Böhmer")).toBe(false);
    expect(same("Desa Kitsuné Tuesday", "Juno: Desa Kitsuné Tuesday", "Desa Kitsuné")).toBe(false);
  });

  it("needs the same venue and date", () => {
    expect(sameShow(at("Gorgon City"), at("Gorgon City", "The Court"))).toBe(false);
    expect(sameShow(at("Gorgon City"), at("Gorgon City", undefined, "2027-03-06"))).toBe(false);
  });

  it("knows a weekly night on its other dates, and never takes a guest for it", () => {
    const savaya = (date: string, artist: string) => ({ destination: "bali", venue: "Savaya", date, artist });
    const lastLight = { ...savaya("2027-01-25", "Last Light"), weekly: "mon" as const };
    expect(sameShow(lastLight, savaya("2027-02-08", "LAST LIGHT"))).toBe(true);
    expect(sameShow(savaya("2027-02-08", "LAST LIGHT"), lastLight)).toBe(true);
    expect(sameShow(lastLight, savaya("2027-02-09", "LAST LIGHT"))).toBe(false);
    expect(sameShow(lastLight, savaya("2027-02-08", "Adam Ten"))).toBe(false);
    expect(sameShow(lastLight, savaya("2027-02-08", "Last Light: Adam Ten"))).toBe(false);
  });
});
