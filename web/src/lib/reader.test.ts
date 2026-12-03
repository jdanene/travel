import { describe, expect, it } from "vitest";
import { postCard, roomFacts } from "./reader";

describe("postCard", () => {
  it("keeps a card's known fields", () => {
    expect(postCard({ ok: true, name: "keinemusik", kind: "image", caption: "first show" })).toEqual({ name: "keinemusik", kind: "image", caption: "first show" });
  });
  it("refuses a name that is not an account", () => {
    expect(postCard({ name: "x y", kind: "image" })).toBeNull();
  });
  it("keeps the verified mark and the second account's picture only when they are well formed", () => {
    expect(postCard({ name: "a", kind: "image", verified: true, also: "b", alsoAvatarUrl: "https://cdn.example/b.jpg" })).toEqual({ name: "a", kind: "image", verified: true, also: "b", alsoAvatarUrl: "https://cdn.example/b.jpg" });
    expect(postCard({ name: "a", kind: "image", verified: "yes", alsoAvatarUrl: "https://cdn.example/b.jpg" })).toEqual({ name: "a", kind: "image" });
  });
  it("drops a picture that is not https", () => {
    expect(postCard({ name: "a", kind: "video", avatarUrl: "http://cdn.example/a.jpg" })).toEqual({ name: "a", kind: "video" });
  });
});

describe("roomFacts", () => {
  it("keeps a room's facts as the page stated them", () => {
    expect(roomFacts({ ok: true, name: "Villa", bedrooms: 4, beds: 4, baths: 3, rating: 4.88, reviewCount: 26 })).toEqual({ bedrooms: 4, beds: 4, baths: 3, rating: 4.88, reviewCount: 26 });
  });
  it("drops each value the database would refuse, one by one", () => {
    expect(roomFacts({ bedrooms: 0, baths: 1.25, rating: 7, reviewCount: 2.5, isNew: "yes" })).toEqual({});
  });
  it("keeps a strip of a0.muscache.com photos only when two or more are good", () => {
    const good = ["https://a0.muscache.com/a.jpg", "https://a0.muscache.com/b.jpg"];
    expect(roomFacts({ photos: [good[0], "http://a0.muscache.com/b.jpg", "https://evil.example/c.jpg"] })).toEqual({});
    expect(roomFacts({ photos: [...good, ...good, ...good, "https://a0.muscache.com/g.jpg"] }).photos).toHaveLength(6);
  });
});
