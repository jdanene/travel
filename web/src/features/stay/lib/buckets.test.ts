import { describe, expect, it } from "vitest";
import { bedLine, placedStays, stayBuckets, stayLocks, stayRows, staleLocks, type Placed } from "./buckets";

/** A stay as the bucket rule sees it, with only what a case needs. */
const placed = (id: string, city: string, from?: string, to?: string, more: Partial<Placed> = {}): Placed => ({
  id,
  city,
  ...(from ? { from } : {}),
  ...(to ? { to } : {}),
  at: 0,
  hearts: 0,
  ...more,
});

// The mock's data (local/stay-timeline/mock-5.html): two Bali stays, a locked Koh Phangan stay, Bangkok, and Phuket with no dates.
const MOCK = [
  placed("kuta", "Bali", "2027-02-15", "2027-02-22", { at: 1, hearts: 3 }),
  placed("seminyak", "Bali", "2027-02-16", "2027-02-22", { at: 2, hearts: 1 }),
  placed("haad-rin", "Koh Phangan", "2027-02-22", "2027-02-28", { at: 3, hearts: 4, lockedAt: 9 }),
  placed("sukhumvit", "Bangkok", "2027-03-01", "2027-03-03", { at: 4, hearts: 1 }),
  placed("kata", "Phuket", undefined, undefined, { at: 5 }),
];

describe("stayBuckets", () => {
  it("groups the mock's stays by city and nights, in date order, the dateless last", () => {
    expect(stayBuckets(MOCK)).toEqual([
      { key: "kuta", city: "Bali", from: "2027-02-15", to: "2027-02-22", ids: ["kuta", "seminyak"], locked: false },
      { key: "haad-rin", city: "Koh Phangan", from: "2027-02-22", to: "2027-02-28", ids: ["haad-rin"], locked: true },
      { key: "sukhumvit", city: "Bangkok", from: "2027-03-01", to: "2027-03-03", ids: ["sukhumvit"], locked: false },
      { key: "kata", city: "Phuket", ids: ["kata"], locked: false },
    ]);
  });

  it("chains overlaps: the first and the last stay share a bucket through the middle one", () => {
    const chain = [placed("a", "Bali", "2027-02-10", "2027-02-14"), placed("c", "Bali", "2027-02-16", "2027-02-20"), placed("b", "Bali", "2027-02-13", "2027-02-17")];
    expect(stayBuckets(chain).map(({ from, to, ids }) => ({ from, to, ids: [...ids].sort() }))).toEqual([{ from: "2027-02-10", to: "2027-02-20", ids: ["a", "b", "c"] }]);
  });

  it("does not count a check-out on the day of the next check-in as an overlap", () => {
    const back = [placed("a", "Bali", "2027-02-10", "2027-02-14"), placed("b", "Bali", "2027-02-14", "2027-02-18")];
    expect(stayBuckets(back).map((bucket) => bucket.ids)).toEqual([["a"], ["b"]]);
  });

  it("puts a check-in only, and no nights at all, under the city's one No dates yet bucket", () => {
    const some = [placed("a", "Bali", "2027-02-10", "2027-02-14"), placed("b", "Bali", "2027-02-12"), placed("c", "bali", "2027-02-12", "2027-02-12", { at: 1 })];
    expect(stayBuckets(some)).toEqual([
      { key: "a", city: "Bali", from: "2027-02-10", to: "2027-02-14", ids: ["a"], locked: false },
      { key: "b", city: "Bali", ids: ["b", "c"], locked: false },
    ]);
  });

  it("never puts two cities on the same dates in one bucket", () => {
    const both = [placed("kp", "Koh Phangan", "2027-02-10", "2027-02-14"), placed("bali", "Bali", "2027-02-10", "2027-02-14")];
    expect(stayBuckets(both).map((bucket) => bucket.city)).toEqual(["Bali", "Koh Phangan"]);
  });

  it("puts the locked stay first, then the most hearts, then the oldest", () => {
    const ranked = [
      placed("old", "Bali", "2027-02-10", "2027-02-14", { at: 1, hearts: 2 }),
      placed("loved", "Bali", "2027-02-10", "2027-02-14", { at: 2, hearts: 5 }),
      placed("locked", "Bali", "2027-02-11", "2027-02-14", { at: 3, lockedAt: 4 }),
      placed("new", "Bali", "2027-02-10", "2027-02-14", { at: 4, hearts: 2 }),
    ];
    expect(stayBuckets(ranked)[0].ids).toEqual(["locked", "loved", "old", "new"]);
  });
});

describe("stayRows", () => {
  it("puts the mock's one free night between Koh Phangan and Bangkok", () => {
    const rows = stayRows(stayBuckets(MOCK), { from: "2027-02-15", to: "2027-03-03" });
    expect(rows.map((row) => (row.kind === "gap" ? `gap ${row.from}–${row.to}` : row.bucket.city))).toEqual(["Bali", "Koh Phangan", "gap 2027-02-28–2027-03-01", "Bangkok", "Phuket"]);
  });

  it("treats a stay outside the trip's dates as an ordinary bucket, and draws no gaps before the dates are confirmed", () => {
    const early = stayBuckets([placed("x", "Bali", "2027-02-01", "2027-02-05"), placed("y", "Bali", "2027-02-14", "2027-02-20")]);
    const rows = stayRows(early, { from: "2027-02-15", to: "2027-02-22" });
    expect(rows.map((row) => (row.kind === "gap" ? `gap ${row.from}–${row.to}` : row.bucket.key))).toEqual(["x", "y", "gap 2027-02-20–2027-02-22"]);
    expect(stayRows(early, null).map((row) => row.kind)).toEqual(["bucket", "bucket"]);
  });
});

describe("stayLocks", () => {
  it("reads a lock on a stay", () => {
    const stay = { options: { a: { url: "https://x", name: "A", area: "Kuta", addedBy: "m", at: 1 } }, locks: { a: { by: "o", at: 7 } } };
    expect(stayLocks(stay)).toEqual({ a: 7 });
  });

  it("counts an older per-destination confirm as a lock on its stay, and drops a lock on a stay that is gone", () => {
    const stay = {
      options: { a: { url: "https://x", name: "A", area: "Kuta", addedBy: "m", at: 1 } },
      locks: { gone: { by: "o", at: 3 } },
      confirmed: { bali: { stayId: "a", by: "o", at: 5 }, kp: { stayId: "missing", by: "o", at: 6 } },
    };
    expect(stayLocks(stay)).toEqual({ a: 5 });
  });
});

describe("placedStays", () => {
  it("names each stay's city as the friend gave it, the trip's spelling when it is a destination", () => {
    const stay = {
      options: {
        a: { city: "bali", destination: "bali", url: "https://x", name: "A", area: "Kuta", addedBy: "m", at: 1, from: "2027-02-15", to: "2027-02-22" },
        b: { city: "Bangkok", url: "https://y", name: "B", area: "Sukhumvit", addedBy: "m", at: 2 },
      },
      hearts: { a: { m: true as const, n: true as const } },
    };
    expect(placedStays(stay, [{ id: "bali", name: "Bali" }])).toEqual([
      { id: "a", city: "Bali", from: "2027-02-15", to: "2027-02-22", at: 1, hearts: 2 },
      { id: "b", city: "Bangkok", at: 2, hearts: 0 },
    ]);
  });

  it("falls back on the destination's name for a stay added before cities", () => {
    const stay = { options: { old: { destination: "kp", url: "https://z", name: "Old", area: "Haad Rin", addedBy: "m", at: 1 } } };
    expect(placedStays(stay, [{ id: "kp", name: "Koh Phangan" }])[0].city).toBe("Koh Phangan");
  });
});

describe("staleLocks", () => {
  it("keeps two locks in one bucket", () => {
    const stay = { options: { a: OPTION, b: OPTION }, locks: { a: { by: "o", at: 2 }, b: { by: "o", at: 3 } } };
    expect(staleLocks(stay)).toEqual({ unlock: [], unconfirm: [] });
  });

  it("clears only a lock and an older confirm that name a stay that is gone", () => {
    const stay = { options: { a: OPTION, b: OPTION }, locks: { gone: { by: "o", at: 1 } }, confirmed: { bali: { stayId: "b", by: "o", at: 2 }, kp: { stayId: "gone", by: "o", at: 2 } } };
    expect(staleLocks(stay)).toEqual({ unlock: ["gone"], unconfirm: ["kp"] });
  });
});

describe("bedLine", () => {
  const open = (guests?: number) => ({ ...(guests ? { guests } : {}), unavailable: false });
  it("says how many of those in have a bed, and marks a gap", () => {
    expect(bedLine([open(5), open(3)], 9)).toEqual({ text: "8 of 9 in have a bed", short: true });
  });

  it("says all have a bed, with the spare places", () => {
    expect(bedLine([open(6), open(3)], 9)).toEqual({ text: "All 9 in have a bed", short: false });
    expect(bedLine([open(6), open(5)], 9)).toEqual({ text: "All 9 in have a bed · 2 spare", short: false });
  });

  it("names a locked stay with no people set, and one marked unavailable, and counts neither", () => {
    expect(bedLine([open(5), open()], 9)).toEqual({ text: "5 of 9 in have a bed · 1 stay has no people set", short: true });
    expect(bedLine([open(5), { guests: 4, unavailable: true }], 9)).toEqual({ text: "5 of 9 in have a bed · 1 stay is unavailable", short: true });
  });

  it("says nobody is in yet, and gives no line for one lock", () => {
    expect(bedLine([open(5), open(3)], 0)).toEqual({ text: "Beds for 8 · nobody is in yet", short: false });
    expect(bedLine([open(4)], 9)).toEqual({ text: "4 of 9 in have a bed", short: true });
    expect(bedLine([], 9)).toBeNull();
  });
});

const OPTION = { url: "https://x", name: "X", area: "Kuta", addedBy: "m", at: 1 };
