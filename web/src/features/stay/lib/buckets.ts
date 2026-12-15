import { idFromName } from "../../../lib/ids";
import type { Stay } from "../../../types/trip";

/** One stay as the bucket rule sees it. */
export interface Placed {
  id: string;
  /** The city the list names it by ("Bali"). Two spellings that read the same without case and spaces are one city. */
  city: string;
  /** Its check-in and check-out, "YYYY-MM-DD". */
  from?: string;
  to?: string;
  /** When it was added. */
  at: number;
  /** How many friends hearted it. */
  hearts: number;
  /** When an organizer locked it in; absent while it is not locked. */
  lockedAt?: number;
}

/** A city and a stretch of nights, with the stays inside it (design exception 65). */
export interface Bucket {
  /** The id of its oldest stay, which stays the same while other stays join it. */
  key: string;
  /** The city as its oldest stay names it. */
  city: string;
  /** Its first and last day: the earliest check-in and the latest check-out. Both are absent for "No dates yet". */
  from?: string;
  to?: string;
  /** Its stays: the locked ones first, then the most hearts, then the oldest. */
  ids: string[];
  /** True when one of its stays is locked in. */
  locked: boolean;
}

/** A row of the Stay list: a bucket, or nights inside the trip's dates that no stay covers. */
export type StayRow = { kind: "bucket"; bucket: Bucket } | { kind: "gap"; from: string; to: string };

/** A stay has nights when it has both days and leaves after it arrives. */
const hasNights = (stay: Placed): stay is Placed & { from: string; to: string } => stay.from !== undefined && stay.to !== undefined && stay.from < stay.to;

/** Locked first (the earliest lock first), then the most hearts, then the oldest. */
const rank = (a: Placed, b: Placed) =>
  (a.lockedAt ?? Infinity) - (b.lockedAt ?? Infinity) || b.hearts - a.hearts || a.at - b.at || a.id.localeCompare(b.id);

/** The bucket of some stays of one city: its oldest stay names it and keys it. */
function bucketOf(stays: Placed[], from?: string, to?: string): Bucket {
  const oldest = [...stays].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))[0];
  return {
    key: oldest.id,
    city: oldest.city,
    ...(from && to ? { from, to } : {}),
    ids: [...stays].sort(rank).map((stay) => stay.id),
    locked: stays.some((stay) => stay.lockedAt !== undefined),
  };
}

/**
 * Groups the stays into buckets: a city and a stretch of nights (owner,
 * 3 Dec 2026: "if we enter a airbnb its already grouped on its timeline",
 * "if we do two airbnb for same timeline it organizes under same bucket").
 * Stays in the same city whose nights overlap share a bucket, and the
 * overlap can chain: a stay that overlaps the second of two overlapping
 * stays joins them, even when it misses the first. A check-out on the day
 * of the next check-in is no overlap. Stays in different cities never
 * share a bucket. A bucket runs from its earliest check-in to its latest
 * check-out. A stay without nights (no dates, a check-in only, or a
 * check-out on its own check-in day) goes into its city's one "No dates
 * yet" bucket.
 *
 * Inputs: stays — every stay, as placedStays() gives them.
 * Output: the dated buckets by their first day (then last day, then city),
 *   then the "No dates yet" buckets by city. Inside a bucket the locked
 *   stays come first, then the most hearts, then the oldest.
 * Examples (tests in buckets.test.ts):
 *   the mock: Kuta 15–22 Feb and Seminyak 16–22 Feb in Bali, Haad Rin 22–28 Feb locked, Bangkok 1–3 Mar, Phuket with no dates
 *     → Bali 15–22 Feb [Kuta, Seminyak], Koh Phangan 22–28 Feb locked, Bangkok 1–3 Mar, Phuket no dates
 *   Bali 10–14, 16–20 and 13–17 Feb                → one bucket, 10–20 Feb (the chain)
 *   Bali 10–14 and 14–18 Feb                       → two buckets
 *   Bali 10–14 Feb, Bali from 12 Feb, Bali 12–12   → Bali 10–14 Feb, then "Bali · No dates yet" with the other two
 *   Bali and Koh Phangan, both 10–14 Feb           → two buckets, Bali first
 *   locked, 5 hearts, 2 hearts (older), 2 hearts   → in that order
 */
export function stayBuckets(stays: Placed[]): Bucket[] {
  const byCity = new Map<string, Placed[]>();
  for (const stay of stays) {
    const city = idFromName(stay.city);
    byCity.set(city, [...(byCity.get(city) ?? []), stay]);
  }
  const dated: Bucket[] = [];
  const dateless: Bucket[] = [];
  for (const inCity of byCity.values()) {
    const withNights = inCity.filter(hasNights).sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
    let run: Array<Placed & { from: string; to: string }> = [];
    let end = "";
    for (const stay of withNights) {
      if (run.length > 0 && stay.from >= end) {
        dated.push(bucketOf(run, run[0].from, end));
        run = [];
      }
      run.push(stay);
      if (stay.to > end || run.length === 1) end = stay.to;
    }
    if (run.length > 0) dated.push(bucketOf(run, run[0].from, end));
    const without = inCity.filter((stay) => !hasNights(stay));
    if (without.length > 0) dateless.push(bucketOf(without));
  }
  const byName = (a: Bucket, b: Bucket) => a.city.localeCompare(b.city);
  dated.sort((a, b) => a.from!.localeCompare(b.from!) || a.to!.localeCompare(b.to!) || byName(a, b));
  return [...dated, ...dateless.sort(byName)];
}

/**
 * The rows of the Stay list: the buckets in date order, with a "No stay
 * yet" row for the nights inside the trip's confirmed dates that no dated
 * bucket covers, in its place by date. A stay outside the trip's dates is
 * an ordinary bucket. The "No dates yet" buckets come last.
 *
 * Inputs: buckets — stayBuckets(); trip — the confirmed dates, or null
 *   before the organizer confirms them (then there are no gaps).
 * Output: the rows. A gap runs from its first free night to the morning
 *   after its last, so "28 Feb – 1 Mar" is one night.
 * Examples (tests in buckets.test.ts):
 *   the mock, trip 15 Feb – 3 Mar → Bali, Koh Phangan, a gap 28 Feb – 1 Mar, Bangkok, Phuket
 *   Bali 1–5 Feb and 14–20 Feb, trip 15–22 Feb → both buckets, then a gap 20–22 Feb; with no trip dates, no gap
 */
export function stayRows(buckets: Bucket[], trip: { from: string; to: string } | null): StayRow[] {
  const dated = buckets.filter((bucket) => bucket.from !== undefined);
  const rows: StayRow[] = dated.map((bucket) => ({ kind: "bucket", bucket }));
  if (trip && trip.from < trip.to) {
    let free = trip.from;
    for (const bucket of dated) {
      if (bucket.to! <= free || bucket.from! >= trip.to) continue;
      if (bucket.from! > free) rows.push({ kind: "gap", from: free, to: bucket.from! });
      free = bucket.to!;
    }
    if (free < trip.to) rows.push({ kind: "gap", from: free, to: trip.to });
  }
  const first = (row: StayRow) => (row.kind === "gap" ? row.from : row.bucket.from!);
  rows.sort((a, b) => first(a).localeCompare(first(b)));
  return [...rows, ...buckets.filter((bucket) => bucket.from === undefined).map((bucket): StayRow => ({ kind: "bucket", bucket }))];
}

/**
 * Which stays are locked in, and since when (design exception 65). A lock
 * is per stay, at stay/locks/<stay id>. A confirm from before it, one per
 * destination at stay/confirmed/<destination>, still counts as a lock on
 * its stay. A lock or a confirm on a stay that is gone counts as none.
 *
 * Inputs: stay — the trip's stay branch.
 * Output: stay id → when it was locked.
 * Examples (tests in buckets.test.ts):
 *   locks: { a: { at: 7 } }                                       → { a: 7 }
 *   locks on a gone stay; confirmed bali → a, kp → a missing stay → { a: 5 }
 */
export function stayLocks(stay: Stay | undefined): Record<string, number> {
  const options = stay?.options ?? {};
  const found: Record<string, number> = {};
  for (const { stayId, at } of Object.values(stay?.confirmed ?? {})) if (options[stayId]) found[stayId] = at;
  for (const [id, { at }] of Object.entries(stay?.locks ?? {})) if (options[id]) found[id] = Math.min(at, found[id] ?? Infinity);
  return found;
}

/**
 * Every stay as the bucket rule sees it: its city, its days, its hearts and
 * its lock. A stay's city is the one the friend gave, spelled as the trip's
 * destination when it is one; a stay added before cities existed has only
 * a destination, and takes its name, else its area's.
 *
 * Inputs: stay — the trip's stay branch; destinations — the trip's, id and name.
 * Output: one Placed per stay, in no order.
 * Examples (tests in buckets.test.ts):
 *   city "bali" (a destination), 2 hearts → city "Bali", hearts 2; city "Bangkok", no hearts → "Bangkok", 0
 *   destination kp and no city            → "Koh Phangan"
 */
export function placedStays(stay: Stay | undefined, destinations: Array<{ id: string; name: string }>): Placed[] {
  const locks = stayLocks(stay);
  return Object.entries(stay?.options ?? {}).map(([id, option]) => {
    const given = option.city ?? destinations.find((place) => place.id === option.destination)?.name ?? option.area;
    const city = destinations.find((place) => idFromName(place.name) === idFromName(given))?.name ?? given;
    return {
      id,
      city,
      ...(option.from ? { from: option.from } : {}),
      ...(option.to ? { to: option.to } : {}),
      at: option.at,
      hearts: Object.keys(stay?.hearts?.[id] ?? {}).length,
      ...(locks[id] !== undefined ? { lockedAt: locks[id] } : {}),
    };
  });
}

/**
 * What a lock write tidies on the way: a lock or an older confirm left
 * naming a stay that is gone. Locks on stays that exist all stay, in the
 * stay's bucket too: a bucket may hold more than one stay locked in, such
 * as a 3-bedroom villa and a second place for the same nights (design
 * exception 75; owner, 14 Dec 2026: "we might have to put a place with only
 * 3 bedrooms").
 *
 * Inputs: stay — the trip's stay branch.
 * Output: { unlock: stay ids whose lock goes, unconfirm: destinations whose confirm goes }.
 * Examples (tests in buckets.test.ts):
 *   a and b locked in one bucket, both there      → { unlock: [], unconfirm: [] }
 *   a lock on a gone stay; confirmed bali → b (there), kp → a gone stay → { unlock: ["gone"], unconfirm: ["kp"] }
 */
export function staleLocks(stay: Stay | undefined): { unlock: string[]; unconfirm: string[] } {
  const options = stay?.options ?? {};
  const unlock = Object.keys(stay?.locks ?? {}).filter((id) => !options[id]);
  const unconfirm = Object.entries(stay?.confirmed ?? {})
    .filter(([, confirm]) => !options[confirm.stayId])
    .map(([destination]) => destination);
  return { unlock, unconfirm };
}

/**
 * The line a bucket's row gives when it holds more than one stay locked in:
 * how many of the friends who said "I'm in" the locked stays hold, so a gap
 * shows before anyone books (design exception 75; owner, 14 Dec 2026: "the
 * number of people splitting needs to be highlighted it cant be hidden").
 * A locked stay counts its guests, the people splitting it. A locked stay a
 * friend marked unavailable counts none, and one with no number counts
 * none; the line names each, so a count is never quietly short.
 *
 * Inputs: locked — the bucket's stays locked in, each with its guests
 *   (absent when not set) and whether it is marked unavailable; inCount —
 *   how many friends replied "I'm in", 0 or more.
 * Output: { text, short }, short when fewer people have a bed than are in;
 *   null with no stay locked in.
 * Examples (tests in buckets.test.ts):
 *   5 and 3 locked, 9 in          → "8 of 9 in have a bed", short
 *   6 and 3, 9 in                 → "All 9 in have a bed"
 *   6 and 5, 9 in                 → "All 9 in have a bed · 2 spare"
 *   5 and one not set, 9 in       → "5 of 9 in have a bed · 1 stay has no people set", short
 *   5 and 4 marked unavailable, 9 → "5 of 9 in have a bed · 1 stay is unavailable", short
 *   5 and 3, nobody in            → "Beds for 8 · nobody is in yet"
 *   one stay for 4 locked, 9 in   → "4 of 9 in have a bed", short (a lone place too small shows)
 *   nothing locked                → null
 */
export function bedLine(locked: Array<{ guests?: number; unavailable: boolean }>, inCount: number): { text: string; short: boolean } | null {
  if (locked.length < 1) return null;
  const open = locked.filter((one) => !one.unavailable);
  const beds = open.reduce((sum, one) => sum + (one.guests ?? 0), 0);
  const unset = open.filter((one) => !one.guests).length;
  const gone = locked.length - open.length;
  const stays = (n: number) => (n === 1 ? "1 stay has" : `${n} stays have`);
  const notes = [unset ? `${stays(unset)} no people set` : null, gone ? `${gone === 1 ? "1 stay is" : `${gone} stays are`} unavailable` : null];
  const line = (head: string) => [head, ...notes].filter(Boolean).join(" · ");
  if (inCount === 0) return { text: line(`Beds for ${beds} · nobody is in yet`), short: false };
  if (beds < inCount) return { text: line(`${beds} of ${inCount} in have a bed`), short: true };
  return { text: line(`All ${inCount} in have a bed${beds > inCount ? ` · ${beds - inCount} spare` : ""}`), short: false };
}
