import { describe, expect, it } from "vitest";
import { cannotText, textLine } from "./textWords";

// The header examples of cannotText, and the length limit.
describe("cannotText", () => {
  it("says why words cannot go as a text", () => {
    expect(cannotText("  ", 300)).toBe("Add words to text it to phones.");
    expect(cannotText("Hi", 300)).toBeNull();
    expect(cannotText("x".repeat(301), 300)).toBe("A text takes 300 characters at most; this has 301.");
  });
});

describe("textLine", () => {
  it("says where Send goes, or why it waits", () => {
    expect(textLine("", 300, false)).toEqual({ line: "Goes to the Feed and everyone's phones.", blocked: true });
    expect(textLine("", 300, true)).toEqual({ line: "Add words to text it to phones.", blocked: true });
    expect(textLine("Hi", 300, false)).toEqual({ line: "Goes to the Feed and everyone's phones.", blocked: false });
  });
});
