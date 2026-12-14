import { describe, expect, it } from "vitest";
import { cannotText } from "./textWords";

// The header examples of cannotText, and the length limit.
describe("cannotText", () => {
  it("says why words cannot go as a text", () => {
    expect(cannotText("  ", 300)).toBe("A text needs words. Add some, or choose Feed only.");
    expect(cannotText("Hi", 300)).toBeNull();
    expect(cannotText("x".repeat(301), 300)).toBe("A text takes 300 characters at most; this has 301.");
  });
});
