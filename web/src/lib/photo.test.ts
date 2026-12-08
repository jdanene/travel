import { describe, expect, it } from "vitest";
import { gifSize, landscapeCrop, photoSize, postSize, squareCrop } from "./photo";

// The header examples of squareCrop and photoSize.
describe("squareCrop", () => {
  it("centres the square on a landscape phone photo", () => {
    expect(squareCrop(4032, 3024)).toEqual({ x: 504, y: 0, side: 3024 });
  });
  it("rounds an odd leftover down on a tall picture", () => {
    expect(squareCrop(3, 8)).toEqual({ x: 0, y: 2, side: 3 });
  });
});

describe("photoSize", () => {
  it("accepts a small JPEG data URL", () => {
    expect(photoSize("data:image/jpeg;base64,/9j/4AAQ")).toBe("ok");
  });
  it("refuses a PNG and a JPEG one character over the limit", () => {
    expect(photoSize("data:image/png;base64,iVBOR")).toBe("not-jpeg");
    expect(photoSize("data:image/jpeg;base64," + "A".repeat(30001 - 23))).toBe("too-big");
  });
});

describe("landscapeCrop", () => {
  it("keeps a landscape phone photo whole at 640 x 480", () => {
    expect(landscapeCrop(4032, 3024)).toEqual({ x: 0, y: 0, w: 4032, h: 3024, width: 640, height: 480 });
  });
  it("cuts a portrait photo to 4:3 around its middle", () => {
    expect(landscapeCrop(3000, 4000)).toEqual({ x: 0, y: 875, w: 3000, h: 2250, width: 640, height: 480 });
  });
});

// The header examples of postSize and gifSize (design exception 68).
describe("postSize", () => {
  it("shrinks a landscape phone photo to 1280 px on its long side", () => {
    expect(postSize(4032, 3024)).toEqual({ width: 1280, height: 960 });
  });
  it("never enlarges a small photo, and keeps a pixel of a very thin one", () => {
    expect(postSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(postSize(10, 20000)).toEqual({ width: 1, height: 1280 });
  });
});

describe("gifSize", () => {
  const bytes = (head: string, rest: number[]) => new Uint8Array([...head].map((c) => c.charCodeAt(0)).concat(rest));
  it("reads a GIF's width and height, low byte first", () => {
    expect(gifSize(bytes("GIF89a", [0x40, 0x01, 0xf0, 0x00]))).toEqual({ width: 320, height: 240 });
  });
  it("refuses a PNG, and a GIF with a side of 0", () => {
    expect(gifSize(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]))).toBeNull();
    expect(gifSize(bytes("GIF89a", [0, 0, 0xf0, 0]))).toBeNull();
  });
});
