import { describe, expect, it } from "vitest";
import type { Member } from "../../../types/trip";
import { recipients } from "./texts";

// The header examples of recipients (made-up names).
const member = (name: string, reply: Member["reply"]): Member => ({ name, reply, at: 1 });
const phones = { rb: {}, lc: {} };
const members = { rb: member("RB", "in"), lc: member("LC", "maybe") };

describe("recipients", () => {
  it("picks by reply, in name order", () => {
    expect(recipients("all", phones, members)).toEqual(["lc", "rb"]);
    expect(recipients("maybe", phones, members)).toEqual(["lc"]);
    expect(recipients("in", { rb: {} }, {})).toEqual([]);
  });

  it("picks the ticked people who still have a number", () => {
    expect(recipients("chosen", phones, members, ["rb", "zz"])).toEqual(["rb"]);
    expect(recipients("chosen", phones, members)).toEqual([]);
  });
});
