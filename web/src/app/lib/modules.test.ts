import { describe, expect, it } from "vitest";
import { modules } from "./modules";

// The header examples of modules() and allSet(), one test each.

describe("modules", () => {
  it("counts events on the Events button", () => {
    const show = { destination: "kohPhangan", venue: "Haad Rin Beach", date: "2027-02-22", artist: "Full Moon Party", verified: true, source: "seed" as const, at: 1 };
    expect(modules({ parties: { shows: { fmp: show } } }, "rb").find((module) => module.id === "parties")!.lines).toEqual(["1 event · I'm in"]);
  });

  const option = { from: "2027-02-13", to: "2027-02-23" };
  const dates = (name: string) => modules({ dates: { options: { o1: option }, confirmed: { optionId: name, by: "dom", at: 1 } } }, "rb")[0];

  it("moves Dates to the flyer once confirmed, as Trip dates", () => {
    expect(dates("o1")).toEqual({ id: "dates", name: "Trip dates", inFlyer: true, lines: ["13–23 Feb"] });
  });

  it("names Dates Potential dates again when the confirmed option is gone", () => {
    expect(dates("gone")).toEqual({ id: "dates", name: "Potential dates", inFlyer: false, lines: ["Tap to answer"] });
  });
});
