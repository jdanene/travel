import { describe, expect, it } from "vitest";
import type { Member } from "../../../types/trip";
import { checkName, joinAs } from "./crew";

// The header examples of checkName and joinAs (made-up names).
const member = (name: string): Member => ({ name, reply: "in", at: 1 });

describe("checkName", () => {
  const members = { rb: member("RB"), ka: member("KA") };
  const expected = { lc: "LC" };

  it("trims a new name, and writes nothing for the same name", () => {
    expect(checkName("  Robert ", "rb", members, expected)).toEqual({ ok: true, name: "Robert" });
    expect(checkName("RB ", "rb", members, expected)).toEqual({ ok: false, why: "unchanged" });
  });

  it("refuses a name a friend who has not replied holds, and lets a member change only its case", () => {
    expect(checkName("lc", "rb", members, expected)).toEqual({ ok: false, why: "taken" });
    expect(checkName("rb", "rb", members, expected)).toEqual({ ok: true, name: "rb" });
  });
});

describe("joinAs", () => {
  it("joins a typed name as the expected friend", () => {
    expect(joinAs("  lc ", {}, { lc: "LC" })).toEqual({ id: "lc", name: "LC" });
  });

  it("follows a renamed member by name, and gives their old name a fresh id", () => {
    const members = { rb: member("Robert") };
    expect(joinAs("robert", members, {})).toEqual({ id: "rb", name: "Robert" });
    expect(joinAs("RB", members, {})).toEqual({ id: "rb-2", name: "RB" });
  });
});
