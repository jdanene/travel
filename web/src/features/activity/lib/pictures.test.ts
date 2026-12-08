import { describe, expect, it } from "vitest";
import { room, tileShape } from "./pictures";

// The header examples of tileShape and room (design exception 68).
describe("tileShape", () => {
  it("keeps a landscape photo's own shape", () => {
    expect(tileShape(1280, 960)).toBeCloseTo(4 / 3);
  });
  it("cuts a phone screenshot to 1:2 and a panorama to 2:1", () => {
    expect(tileShape(590, 1280)).toBe(0.5);
    expect(tileShape(1280, 200)).toBe(2);
  });
});

describe("room", () => {
  it("takes every file while there is room", () => {
    expect(room(0, ["a", "b"])).toEqual({ take: ["a", "b"], left: false });
  });
  it("takes only up to four in all, and says some were left", () => {
    expect(room(3, ["a", "b"])).toEqual({ take: ["a"], left: true });
    expect(room(4, ["a"])).toEqual({ take: [], left: true });
  });
});
