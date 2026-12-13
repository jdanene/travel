/**
 * Finding a place by name, for any feature that puts a place on the map
 * (the Map's "Add to map" and Add an event's venue). Shared, so no feature
 * imports another.
 *
 * The search is Photon (https://photon.komoot.io): free, no key, built on
 * OpenStreetMap data. It covers any kind of place (a beach, a restaurant, a
 * hotel, a viewpoint, a street address) anywhere in the world. Matches in or
 * near the trip's destinations come first, then matches anywhere else;
 * nothing is excluded. The friend's own location is never used.
 *
 * Its terms ask for fair use, so a search waits for three characters and a
 * pause, and sends at most two requests: one biased toward the place the
 * friend is looking at, and one unbiased when the first finds fewer than
 * five. It sends the words typed and that point, nothing else: no referrer,
 * so the trip's address never leaves the page.
 *
 * The full-screen map's area search (searchArea) asks for a kind of place in
 * the part of the map on screen. It runs only when the friend asks (Enter,
 * "Search “x” here", "Search this area"), never while they type, and sends
 * at most five requests (one per word, and one for every place of a whole
 * kind), with the same privacy.
 *
 * Every request from this page waits its turn, one a second (photon()).
 * Photon's public server answers a burst with "503" and then refuses this
 * network for about an hour (seen on 1 Dec 2026 after five requests at once,
 * twice), which would also stop "Add a place" for that hour.
 */

/** A point on the map. */
export interface Spot {
  lat: number;
  lng: number;
}

/** One suggestion: "Single Fin" in "Pecatu, Indonesia", and where it is. */
export interface PlaceHit {
  name: string;
  area?: string;
  lat: number;
  lng: number;
}

const PHOTON = "https://photon.komoot.io/api/";

/** The most suggestions shown. */
export const HITS_MAX = 5;

/** How many results each request asks Photon for; duplicates and nameless ones fall out before the cut to five. */
const ASK = 10;

/** How long a search may take before the page says "No match. Tap the map instead." */
export const SEARCH_WAIT_MS = 5000;

/** How far from a destination's centre a place still counts as in the trip's region. */
const REGION_KM = 150;

/** Latin letters, digits, punctuation and spaces: an area name every friend can read. */
const READABLE = /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}]+$/u;

/**
 * The distance between two spots over the earth's surface, in kilometres.
 *
 * Inputs: two spots.
 * Output: kilometres, rounded nowhere.
 * Examples (checked through nearestDestination() in placeSearch.test.ts):
 *   Canggu to Bali's centre → about 40 km
 */
function km(a: Spot, b: Spot): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * The trip destination nearest a spot, so a place picked anywhere in the
 * world still groups under one destination on the map and in Events.
 *
 * Inputs: destinations — each with its id and centre (one without a centre
 * is skipped); spot — the place.
 * Output: the nearest destination's id, or undefined when none has a centre.
 * Examples (each is a test in placeSearch.test.ts):
 *   Canggu (-8.65, 115.13) among Bali, Koh Phangan, Phuket, Singapore, Koh Samui, Bangkok, Sydney, Melbourne, Perth,
 *     Brisbane, Ho Chi Minh City, Hanoi, Manila → "bali"
 *   CLUB SEEN in Chaweng (9.52, 100.06), 25 km south of Koh Phangan           → "kohSamui"
 *   AETHER in Silom (13.73, 100.54)                                          → "bangkok"
 *   Chiang Mai (18.79, 98.99), far from all thirteen                         → "bangkok"
 *   APLUS Hanoi (21.04, 105.85)                                              → "hanoi"
 *   Phnom Penh (11.56, 104.92), in Cambodia                                  → "hoChiMinhCity"
 *   Octopus in Makati (14.56, 121.03)                                        → "manila"
 *   Boracay (11.96, 121.92), far from all thirteen                           → "manila"
 *   Ivy in Sydney (-33.87, 151.21)                                           → "sydney"
 *   Byron Bay (-28.64, 153.61), in Sydney's state but nearer Brisbane        → "brisbane"
 */
export function nearestDestination(destinations: Array<{ id: string; lat?: number; lng?: number }>, spot: Spot): string | undefined {
  let best: { id: string; far: number } | undefined;
  for (const { id, lat, lng } of destinations) {
    if (typeof lat !== "number" || typeof lng !== "number") continue;
    const far = km({ lat, lng }, spot);
    if (!best || far < best.far) best = { id, far };
  }
  return best?.id;
}

/** Lower case, accents folded, every run of other characters one space. */
const fold = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * How well a name matches what the friend typed, as a rank: lower is
 * better. Ignores case, accents and punctuation.
 *
 * Inputs: name — a place's name; typed — the words in the field.
 * Output: 0 the same words; 1 the name starts with them; 2 every typed
 * word starts a word of the name; 3 the name holds every typed word;
 * 4 anything else.
 * Examples (each is a test in placeSearch.test.ts):
 *   matchRank("Single Fin", "single fin")      → 0
 *   matchRank("Single Fin Bali", "single f")   → 1
 *   matchRank("The Single Fin", "fin sing")    → 2
 *   matchRank("Starbucks", "313 orchard")      → 4
 */
export function matchRank(name: string, typed: string): number {
  const n = fold(name);
  const q = fold(typed);
  if (!q) return 4;
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  const words = n.split(" ");
  const asked = q.split(" ");
  if (asked.every((word) => words.some((own) => own.startsWith(word)))) return 2;
  if (asked.every((word) => n.includes(word))) return 3;
  return 4;
}

/**
 * Turns Photon's answer into suggestions: a name, its area, and where it
 * is. A result with no name takes its address ("313 Orchard Road") when it
 * has one, else it is dropped; a second result with the same name and area
 * is dropped (Photon often lists a bar and its restaurant at one spot, or a
 * path in several pieces).
 *
 * Inputs: answer — Photon's GeoJSON.
 * Output: every suggestion, in Photon's order. The area is the first of
 * district, locality and city that is written in Latin letters, then the
 * country: "Pecatu, Indonesia".
 * Examples (each is a test in placeSearch.test.ts):
 *   Single Fin as a restaurant and as a bar in Pecatu, Indonesia
 *     → one suggestion: { name: "Single Fin", area: "Pecatu, Indonesia", lat: -8.815, lng: 115.0889 }
 *   an ATM with no name at 313 Orchard Road → { name: "313 Orchard Road", … }
 */
export function placeHits(answer: unknown): PlaceHit[] {
  const features = (answer as { features?: unknown[] } | null)?.features ?? [];
  const hits: PlaceHit[] = [];
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  for (const feature of features as Array<{ geometry?: { coordinates?: number[] }; properties?: Record<string, unknown> }>) {
    const [lng, lat] = feature.geometry?.coordinates ?? [];
    const props = feature.properties ?? {};
    const address = text(props.housenumber) && text(props.street) ? `${text(props.housenumber)} ${text(props.street)}` : "";
    const name = text(props.name) || address;
    if (!name || typeof lat !== "number" || typeof lng !== "number") continue;
    const local = [props.district, props.locality, props.city]
      .map((value) => text(value).split(",")[0].trim())
      .find((value) => value !== "" && value !== name && READABLE.test(value));
    const country = text(props.country);
    const area = [local, country && READABLE.test(country) ? country : ""].filter(Boolean).join(", ");
    if (hits.some((hit) => hit.name === name && (hit.area ?? "") === area)) continue;
    hits.push({ name, ...(area ? { area } : {}), lat, lng });
  }
  return hits;
}

/**
 * Orders suggestions for someone planning this trip: the ones within
 * 150 km of a destination first, then the rest of the world; inside each,
 * the best name match first (matchRank), else Photon's order. Keeps five.
 *
 * Inputs: hits — the suggestions, in Photon's order; typed — the words;
 * region — the trip's destination centres.
 * Output: at most five suggestions.
 * Examples (each is a test in placeSearch.test.ts):
 *   "single fin": a Single Fin in Australia, then one in Pecatu → Pecatu first
 */
export function orderHits(hits: PlaceHit[], typed: string, region: Spot[]): PlaceHit[] {
  const near = (hit: PlaceHit) => (region.some((centre) => km(centre, hit) <= REGION_KM) ? 0 : 1);
  return hits
    .map((hit, at) => ({ hit, at, near: near(hit), rank: matchRank(hit.name, typed) }))
    .sort((a, b) => a.near - b.near || a.rank - b.rank || a.at - b.at)
    .slice(0, HITS_MAX)
    .map(({ hit }) => hit);
}

/**
 * Asks Photon for places matching the words: first near a point (the
 * destination picked, or the map's view), then, when that finds fewer than
 * five, anywhere. Each request gives up after five seconds.
 *
 * Inputs: words — at least three characters; near — the point to lean
 * toward; region — the trip's destination centres, which come first;
 * signal — aborts a search the friend typed past.
 * Output: the suggestions (orderHits), or null when Photon failed, was
 * slow, or there is no connection. An aborted search rejects.
 * Examples (checked on the emulator): "single fin" near Bali → "Single Fin · Pecatu, Indonesia" first
 */
export async function searchPlaces(words: string, near: Spot, region: Spot[], signal: AbortSignal): Promise<PlaceHit[] | null> {
  const biased = await ask(words, near, signal);
  if (biased === null) return null;
  let hits = placeHits(biased);
  if (hits.length < HITS_MAX) {
    const anywhere = await ask(words, null, signal);
    if (anywhere !== null) hits = placeHits({ features: [...(biased.features ?? []), ...(anywhere.features ?? [])] });
  }
  return orderHits(hits, words, region);
}

/** One suggestion request to Photon, near a point or anywhere; null when it failed. An abort by the friend rejects. */
function ask(words: string, near: Spot | null, signal: AbortSignal): Promise<{ features?: unknown[] } | null> {
  const url = new URL(PHOTON);
  url.searchParams.set("q", words.trim());
  url.searchParams.set("limit", String(ASK));
  url.searchParams.set("lang", "en");
  if (near) {
    url.searchParams.set("lat", String(near.lat));
    url.searchParams.set("lon", String(near.lng));
  }
  return photon(url, signal);
}

/** The least time between two requests from this page to Photon, which refuses bursts. */
const PHOTON_GAP_MS = 1200;

/** When this page may next send a request to Photon. */
let photonFree = 0;

/**
 * Sends one request to Photon when its turn comes, one a second for the
 * whole page, so two searches close together never burst. A request
 * aborted while it waits takes no turn. Each gives up after five seconds.
 *
 * Inputs: url — the request; signal — the friend's abort.
 * Output: Photon's GeoJSON, or null when it failed, refused (503), was
 * slow or there is no connection. An abort by the friend rejects.
 * Examples (checked against Photon on 1 Dec 2026):
 *   five requests at once → "503" from the second, then no answer at all for about an hour
 *   38 searches, a second apart → 97 requests, 1 answered "503" and its second try answered
 */
async function photon(url: URL, signal: AbortSignal): Promise<{ features?: unknown[] } | null> {
  for (let wait = photonFree - Date.now(); wait > 0; wait = photonFree - Date.now()) await pause(wait, signal);
  photonFree = Date.now() + PHOTON_GAP_MS;
  // One controller for both endings (older phones lack AbortSignal.any).
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), SEARCH_WAIT_MS);
  const cancel = () => stop.abort();
  signal.addEventListener("abort", cancel);
  try {
    const response = await fetch(url, { signal: stop.signal, referrerPolicy: "no-referrer", credentials: "omit" });
    if (!response.ok) return null;
    return (await response.json()) as { features?: unknown[] };
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

/** Waits some milliseconds; rejects at once when the friend aborts. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((done, fail) => {
    if (signal.aborted) return fail(signal.reason);
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      done();
    }, ms);
    const stop = () => {
      clearTimeout(timer);
      fail(signal.reason);
    };
    signal.addEventListener("abort", stop, { once: true });
  });
}

/** A part of the map to search: west, south, east, north, in degrees. */
export type Box = [west: number, south: number, east: number, north: number];

/** One place an area search found: what it is called, what kind of place it is, where. */
export interface AreaHit {
  /** OpenStreetMap's own id, so a place found by two of the search's words shows once. */
  id: string;
  name: string;
  /** Its kind, in words: "Waterfall", "Fitness centre". */
  kind: string;
  area?: string;
  lat: number;
  lng: number;
}

/** The most places one area search shows, so the map stays readable. */
export const AREA_MAX = 60;

/** How many places one area request asks Photon for. */
const AREA_ASK = 40;

/** The widest part of the map one search covers, in degrees: about the size of Bali. */
const AREA_SPAN = 1.2;

/**
 * The part of the map to search: what the map shows, or, when it shows more
 * than about Bali's size, that size around its middle.
 *
 * Inputs: view — the map's bounds as [west, south, east, north].
 * Output: the box to search.
 * Examples (each is a test in placeSearch.test.ts):
 *   [115.1, -8.8, 115.3, -8.6] → the same box
 *   the whole world            → a 1.2° box around its middle
 */
export function searchBox([west, south, east, north]: Box): Box {
  const midLng = (west + east) / 2;
  const midLat = (south + north) / 2;
  const half = AREA_SPAN / 2;
  return [Math.max(west, midLng - half), Math.max(south, midLat - half), Math.min(east, midLng + half), Math.min(north, midLat + half)];
}

/** "fitness_centre" → "Fitness centre"; a bare "yes" says the key instead ("building" → "Building"). */
function kindWords(key: unknown, value: unknown): string {
  const word = typeof value === "string" && value !== "yes" ? value : typeof key === "string" ? key : "place";
  const spaced = word.replace(/_/g, " ").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * Turns Photon's answers to an area search into places, each once.
 *
 * Inputs: answers — Photon's GeoJSON, one per request, in the order the
 * answers came.
 * Output: the first answer's places in Photon's order, then each later
 * answer's new places after them, so a list already on screen only grows
 * at its foot as answers come. A place two answers share is kept once, and
 * a place with no name is called by its kind. At most AREA_MAX.
 * Examples (each is a test in placeSearch.test.ts):
 *   a named waterfall in two answers and an unnamed one → two places, the second called "Waterfall"
 *   a fitness centre → kind "Fitness centre"
 */
export function areaHits(answers: Array<{ features?: unknown[] } | null>): AreaHit[] {
  type Feature = { geometry?: { coordinates?: number[] }; properties?: Record<string, unknown> };
  const features = answers.flatMap((answer) => (answer?.features ?? []) as Feature[]);
  const hits: AreaHit[] = [];
  const seen = new Set<string>();
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  for (const feature of features) {
    const [lng, lat] = feature.geometry?.coordinates ?? [];
    const props = feature.properties ?? {};
    if (typeof lat !== "number" || typeof lng !== "number") continue;
    const id = `${text(props.osm_type)}${text(String(props.osm_id ?? ""))}` || `${lat.toFixed(5)},${lng.toFixed(5)}`;
    const kind = kindWords(props.osm_key, props.osm_value);
    const name = text(props.name) || kind;
    const near = `${name}|${lat.toFixed(3)},${lng.toFixed(3)}`;
    if (seen.has(id) || seen.has(near)) continue;
    seen.add(id);
    seen.add(near);
    const area = [props.district, props.locality, props.city]
      .map((value) => text(value).split(",")[0].trim())
      .find((value) => value !== "" && value !== name && READABLE.test(value));
    hits.push({ id, name, kind, ...(area ? { area } : {}), lat, lng });
    if (hits.length >= AREA_MAX) return hits;
  }
  return hits;
}

/**
 * Searches one part of the map for the kind of place a friend means, as a
 * map search does, with requests to Photon one after another, each kept to
 * the box: first one for every place of the Want's whole kinds, whatever
 * its name ("every"), when it has any, then one per word, kept to the
 * Want's kinds of place. It stops early once it holds AREA_MAX places, or
 * when the first request found every place of the kinds the words could
 * find. A request that fails is asked once more; when it fails again the
 * search ends there, with what it has, and fails when it has nothing. A
 * place's own name (the Want is byName) that finds nothing in the box is
 * asked once more without the box, near its middle, so the place is found
 * wherever it is. Requests wait their turn (photon()), so a five-request
 * search takes about six seconds; the places found so far are handed on
 * after each answer, so the friend sees the first ones in under a second.
 *
 * Inputs: want — from readWant(); box — from searchBox(); signal — aborts
 * a search the friend replaced; onSome — called after each answer that
 * brought new places while more requests are still to come, with every
 * place so far (earlier ones first and in the same order, as areaHits()).
 * Output: { hits, wide } (wide when the places came from outside the box),
 * or null when Photon failed, was slow, or there is no connection. An
 * aborted search rejects and calls onSome no more.
 * Examples (checked against Photon on 1 Dec 2026):
 *   "waterfall" over Bali         → 60 waterfalls (every request's places, kept once)
 *   "gym" over Bali               → fitness centres whatever their names ("Celebrity Fitness", "Soma Fight Club")
 *   "Tegenungan" over Koh Phangan → the Tegenungan waterfall in Bali, wide
 *   "ribeye" over Bali            → onSome with 20 places at 1.4 s, 58 at 2.7 s; 60 at 3.8 s, the first 58 unmoved
 */
export async function searchArea(
  want: { ask: string[]; kinds: string[]; every: string[]; byName: boolean },
  box: Box,
  signal: AbortSignal,
  onSome: (hits: AreaHit[]) => void = () => {},
): Promise<{ hits: AreaHit[]; wide: boolean } | null> {
  const once = (ask: Ask, inBox: boolean) => askArea(ask, inBox ? box : null, box, signal);
  const asks: Ask[] = [...(want.every.length > 0 ? [{ every: want.every }] : []), ...want.ask.map((word) => ({ word, kinds: want.kinds }))];
  // The words find nothing the first request missed when their kinds are all among its kinds and it was not cut short.
  // No kinds means any kind of place, which the first request never covers.
  const wordsAddNothing = (answer: { features?: unknown[] }) =>
    (answer.features?.length ?? 0) < AREA_ASK && want.kinds.length > 0 && want.kinds.every((kind) => want.every.includes(kind));
  const answers: Array<{ features?: unknown[] }> = [];
  let shown = 0;
  for (const [at, ask] of asks.entries()) {
    const answer = (await once(ask, true)) ?? (await once(ask, true));
    if (answer === null) break;
    answers.push(answer);
    const sofar = areaHits(answers);
    if (sofar.length >= AREA_MAX || ("every" in ask && wordsAddNothing(answer)) || at === asks.length - 1) break;
    if (sofar.length > shown && !signal.aborted) onSome(sofar);
    shown = sofar.length;
  }
  if (answers.length === 0) return null;
  const hits = areaHits(answers);
  if (hits.length > 0 || !want.byName) return { hits, wide: false };
  const wider = await once({ word: want.ask[0], kinds: [] }, false);
  return wider ? { hits: areaHits([wider]).slice(0, HITS_MAX), wide: true } : { hits: [], wide: false };
}

/** One area request: words among some kinds of place, or every place of some kinds ("waterway:waterfall"), whatever its name. */
type Ask = { word: string; kinds: string[] } | { every: string[] };

/** One area request to Photon, in the box or near its middle; null when it failed. An abort by the friend rejects. */
function askArea(ask: Ask, box: Box | null, around: Box, signal: AbortSignal): Promise<{ features?: unknown[] } | null> {
  const url = new URL(PHOTON);
  // Photon's categories take "osm.key.value"; a search with categories needs no words.
  if ("every" in ask) url.searchParams.set("include", ask.every.map((kind) => `osm.${kind.replace(":", ".")}`).join(","));
  else {
    url.searchParams.set("q", ask.word);
    for (const kind of ask.kinds) url.searchParams.append("osm_tag", kind);
  }
  url.searchParams.set("limit", String(AREA_ASK));
  url.searchParams.set("lang", "en");
  if (box) url.searchParams.set("bbox", box.map((value) => value.toFixed(5)).join(","));
  else {
    url.searchParams.set("lat", String((around[1] + around[3]) / 2));
    url.searchParams.set("lon", String((around[0] + around[2]) / 2));
  }
  return photon(url, signal);
}
