import { describe, expect, it } from "vitest";
import { carried, room, tileShape } from "./pictures";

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

// The header examples of carried: a paste's or a drop's data, as a browser hands it over.
describe("carried", () => {
  const data = (files: { name: string }[], words: Record<string, string> = {}) => ({ files, getData: (type: string) => words[type] ?? "" });
  it("takes a pasted screenshot as a file", () => {
    const shot = { name: "shot.png" };
    expect(carried(data([shot]))).toEqual({ files: [shot], namesOnly: false, webPicture: false });
  });
  it("sees that a Finder copy's words are only its file name", () => {
    const photo = { name: "IMG_2041.jpg" };
    expect(carried(data([photo], { "text/plain": "IMG_2041.jpg" }))).toEqual({ files: [photo], namesOnly: true, webPicture: false });
  });
  it("knows a picture dragged from another tab, and a plain link", () => {
    expect(carried(data([], { "text/uri-list": "https://example.com/a.jpg?w=800", "text/html": '<img src="https://example.com/a.jpg">' }))).toEqual({ files: [], namesOnly: false, webPicture: true });
    expect(carried(data([], { "text/uri-list": "https://example.com/trip", "text/html": '<a href="https://example.com/trip">trip</a>' }))).toEqual({ files: [], namesOnly: false, webPicture: false });
  });
});
