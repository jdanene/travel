// The events check: reads the pages that announce the clubs' nights (event-sources.mjs)
// and returns the events dated inside the events window. It reads a page's
// schema.org Event data, and, for a club that lists its nights as text or in
// a feed, that club's reader (event-lists.mjs). It calls no AI model. It
// stores nothing: the app writes what it returns (the function has no
// database access).

import { MAX_EVENT_PAGE_BYTES, fetchPage } from "./fetch-page.mjs";
import { SOURCES, onSourceSite } from "./event-sources.mjs";
import { clean, dayOf, decodeEntities, eventImage, eventTimes, ogImage } from "./parse.mjs";

/** The events window, 25 Jan to 31 Mar 2027; database.rules.json allows show dates in it and no others
 * (web/src/features/parties/lib/window.ts holds the same days). */
const SEASON = { from: "2027-01-25", to: "2027-03-31" };
const MAX_EVENTS = 300;
/** Pages fetched at the same time, across all sources. */
const AT_ONCE = 20;
/** One page a night for the window (66 nights); a club with more pages is cut here. */
const MAX_PAGES_PER_SOURCE = 66;
/** List pages read per club, its own page first (its also and nextPage addresses). */
const MAX_LISTS_PER_SOURCE = 4;
/** No new page is opened after this; each open page has its own 6 seconds. */
const START_PAGES_FOR_MS = 10_000;
/** A name a club gives a night before it names the act. */
const PLACEHOLDER = /^(?:(?:special|secret|mystery|surprise) guests?|tba|tbc|to be (?:announced|confirmed))$/i;
/** A name in this many weeks at one club in the season is a series (a house night, a sunset session), not an act. An act
 * on three nights in a row is not a series: Fatboy Slim plays Carriageworks on 5, 6 and 7 March. */
const SERIES_WEEKS = 3;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;


/**
 * Checks every source once, every page of its list (at most 4), and returns the acts it announces from 25 January
 * to 31 March 2027, so the app can add the ones it does not list yet. A
 * source that fails does not stop the others.
 *
 * Inputs: sources, the clubs to read (SOURCES unless a test passes its own).
 *
 * Output: { ok: true, checkedAt, events, failed }.
 *   checkedAt  when the check ran, in milliseconds since 1970.
 *   events     at most 300, by date: { destination, venue, area, date,
 *              artist, link, image?, startTime?, endTime? }, where date is "YYYY-MM-DD" inside the season,
 *              artist is the club's name for the night, and link is the
 *              https page the event came from; image, when the club gives
 *              one, is the night's picture (eventImage in parse.mjs: https,
 *              at most 500 characters, never fetched); startTime and endTime,
 *              when the club gives a real time, are "HH:MM" on the venue's
 *              own clock (eventTimes in parse.mjs; an end may be the next
 *              morning); a subtitle the club adds
 *              after the act is dropped (a source's actName). A night named "Special
 *              guest" or "TBA", or a name the club gives in three or more
 *              weeks of the season, or after itself, alone or with a weekday ("Mustache Bangkok", "Zumana Monday"),
 *              is left out: it is not an act. A party that is itself the
 *              show ("Half Moon Festival", a source's parties) is kept.
 *   failed     [{ venue, reason }], one entry per source that failed, with
 *              the reader's reasons ("not_allowed", "unreadable",
 *              "timeout"). "unreadable" also means the page lists no event
 *              and links to none, has none with the venue's music label (a
 *              source's only), or its list reader does not recognise it
 *              (event-lists.mjs); a feed that lists nothing is no failure. Events read before a failure are kept.
 *
 * Examples (run from a Mac against the live pages on 23 Nov 2026; the
 * offline version is a test in events.test.mjs):
 *   checkEvents() → { ok: true, failed: [], events: [PEGGY GOU 13 Feb, BABY J 14 Feb,
 *     FRANKY RIZARDO 20 Feb, ANTS 27 Feb, BEN BÖHMER 28 Feb, all at Savaya] }
 *     (its 26 other nights in the season are house nights and "Special guest")
 *   checkEvents() with Savaya down → { ok: true, events: [], failed: [{ venue: "Savaya", reason: "unreadable" }] }
 */
export async function checkEvents(sources = SOURCES) {
  const checkedAt = Date.now();
  const stopAt = checkedAt + START_PAGES_FOR_MS;
  const found = [];
  const failed = new Map();
  const fail = (source, reason) => failed.has(source) || failed.set(source, reason);
  // Keeps the shows at the trip's venues. A source of one venue is its own place; a source with places names one per show.
  const keep = (source, events, url) => {
    for (const event of events) {
      const place = source.places ? placeNamed(source.places, event.place) : source;
      if (place && !source.skip?.test(event.name)) found.push({ source, place, event, link: event.link ?? url });
    }
  };

  const open = (source, url) =>
    Date.now() > stopAt ? { ok: false, reason: "timeout" } : fetchPage(url, (next) => onSourceSite(source, next), false, MAX_EVENT_PAGE_BYTES);

  // First the sources' own pages, then the event pages they link to.
  const pages = [];
  await eachAtMost(AT_ONCE, sources, async (source) => {
    const lists = [source.url, ...(source.also ?? [])];
    const nights = new Set();
    for (let at = 0; at < Math.min(lists.length, MAX_LISTS_PER_SOURCE); at++) {
      const page = await open(source, lists[at]);
      if (!page.ok) {
        fail(source, page.reason);
        continue;
      }
      const text = source.only ? labelledItems(page.text, source.only) : page.text;
      const listed = source.list ? source.list(text, page.url, checkedAt) : null;
      const events = listed ?? readEvents(text, page.url);
      const links = eventLinks(text, page.url, source);
      if (!events.length && !links.length && !listed) {
        fail(source, "unreadable");
        continue;
      }
      keep(source, events, page.url);
      links.forEach((link) => nights.add(link));
      for (const next of nextPages(page.text, source)) if (!lists.includes(next)) lists.push(next);
    }
    for (const link of [...nights].filter((url) => inSeason(dayOf(new URL(url).pathname) ?? SEASON.from)).slice(0, MAX_PAGES_PER_SOURCE)) {
      pages.push({ source, link });
    }
  });
  await eachAtMost(AT_ONCE, pages, async ({ source, link }) => {
    const page = await open(source, link);
    if (!page.ok) return fail(source, page.reason);
    if (source.showsOn) {
      const shows = source.showsOn(page.text, page.url);
      return shows ? keep(source, shows, page.url) : fail(source, "unreadable");
    }
    // A night's own page: its event data's picture, or else the page's og:image; its event data's
    // time, or else the time the page states for the night (source.nightTime).
    const image = ogImage(page.text, page.url);
    const time = source.nightTime ? source.nightTime(page.text) : {};
    const events = readEvents(page.text, page.url).map((event) => ({ ...event, ...(event.image || !image ? {} : { image }), ...(event.startTime ? {} : time) }));
    keep(source, events, page.url);
  });

  return {
    ok: true,
    checkedAt,
    // In the order of the sources, not of the answers, so the same source's link is kept every time.
    events: actsInSeason(found.sort((a, b) => sources.indexOf(a.source) - sources.indexOf(b.source))).slice(0, MAX_EVENTS),
    failed: [...failed].map(([source, reason]) => ({ venue: source.venue, reason })),
  };
}

/**
 * Reads the events a page publishes as schema.org data (JSON-LD), the form
 * search engines read, so no club's layout has to be known.
 *
 * Inputs: html, the page as fetched; pageUrl, its address, for a relative picture.
 *
 * Output: [{ name, date, image?, startTime?, endTime? }] for each Event (or a kind of Event, such as
 *   MusicEvent or Festival) that has a name and a start date, in page
 *   order. date is "YYYY-MM-DD" as the club writes it, before any time of
 *   day. image is the Event's own picture (eventImage). startTime and
 *   endTime are the clock of startDate and endDate as written (eventTimes:
 *   a midnight placeholder gives none). A block that is not JSON, and an event without a name or a
 *   readable date, are skipped. A page without such data gives [].
 *
 * Examples (the saved pages are in fixtures/; events.test.mjs runs each):
 *   readEvents(<fixtures/savaya-event.html>)    → [{ name: "PEGGY GOU", date: "2027-02-13", image: "https://cdn.prod.website-files.com/…PEGGY-GOU…webp" }]
 *   readEvents(<fixtures/illuzion-events.html>) → [{ name: "TIMMY TRUMPET", date: "2026-11-27", image: "https://www.illuzionphuket.com/…TIMMY-TRUMPET_IG_FEED.jpg",
 *     startTime: "21:00", endTime: "04:00" }, … 7 nights to 21 Dec]
 *   readEvents(<fixtures/club-seen-events.html>) → 30 nights; O BEACH IBIZA's 8 Sundays run 12:00 to 23:00, the
 *     rest give no time (00:00 to 23:59:59, or a start equal to its end: placeholders)
 *   readEvents(<fixtures/mustache-tickets.html>) → 9 nights to 16 Jan 2027, among them { name: "Rebeca Ark | Saturday 5 December 2026",
 *     date: "2026-12-05", image: "https://mustachebangkok.com/…Rebeca_Ark…png", startTime: "22:00", endTime: "03:30" }
 *   readEvents(<fixtures/zouk-events.html>)     → [{ name: "TGIW", date: "2026-11-25", image: "https://venueeventartist.com/…png" }, … 10 nights to 2 Dec]
 *   readEvents(<fixtures/savaya-calendar.html>) → []   (the calendar only links to the nights)
 *   readEvents('<script type="application/ld+json">{"@graph":[{"@type":"MusicEvent","name":"Fisher &amp; Friends","startDate":"2027-03-13T22:00:00+08:00"},{"@type":"Event","name":"No date"}]}</script>')
 *     → [{ name: "Fisher & Friends", date: "2027-03-13", startTime: "22:00" }]
 */
export function readEvents(html, pageUrl) {
  const events = [];
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    const types = [].concat(node["@type"] ?? []);
    if (types.some((type) => typeof type === "string" && /(?:Event|^Festival)$/.test(type))) {
      const name = typeof node.name === "string" ? clean(decodeEntities(node.name)) : undefined;
      const date = typeof node.startDate === "string" ? dayOf(node.startDate) : null;
      const image = eventImage(node.image, pageUrl);
      if (name && date) events.push({ name, date, ...(image ? { image } : {}), ...eventTimes(node.startDate, node.endDate) });
    }
    for (const value of Object.values(node)) if (value && typeof value === "object") visit(value);
  };
  for (const [, body] of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      visit(JSON.parse(body));
    } catch {
      // A broken block says nothing; the other blocks still count.
    }
  }
  return events;
}

/**
 * Keeps the items of a list page that bear the venue's own label for music,
 * so a venue's markets, sport and conferences are never read as acts.
 *
 * Inputs: html, the list page as fetched. item, where each item of the list
 *   starts, and label, which an item of music holds: two regular
 *   expressions with no flags. An item runs to the start of the next one,
 *   and the last one to the end of the page, so label must not match
 *   anything after the list.
 *
 * Output: the items that match label, joined in page order, for readEvents
 *   and the links. "" when none does, so a venue that redesigns its page
 *   or drops its labels gives nothing, not everything.
 *
 * Examples (the first runs on the saved page in fixtures/; each is a test in events.test.mjs):
 *   labelledItems(<fixtures/superordinary-events.html>, superordinary.only) → Sasha & John Digweed, Touch Bass 2027 and
 *     My Home Is The Rave – Brisbane; not Beyond the Bout (sport) or the guitar show (market)
 *   labelledItems("<li>Gin<b>Other</b><li>DJ<b>Music</b>", { item: /<li>/, label: /<b>Music</ }) → "<li>DJ<b>Music</b>"
 *   labelledItems("<p>A new page</p>", { item: /<li>/, label: /<b>Music</ })                     → ""
 */
export function labelledItems(html, { item, label }) {
  const starts = [...html.matchAll(new RegExp(item, "g"))].map((match) => match.index);
  return starts.map((start, at) => html.slice(start, starts[at + 1])).filter((text) => label.test(text)).join("");
}

/**
 * Finds which of the trip's venues a listings page or a promoter means, so
 * one page can cover many venues. A show anywhere else is not the trip's.
 *
 * Inputs: places, [{ venue, aliases? }], aliases being other names the pages
 *   use. names, the venue as the page names it, or the lines that hold it.
 * Output: the place, or undefined. Capitals, accents, punctuation, "The" at
 *   the start, and anything after a bracket or a comma do not count. The
 *   rest of the name must be the same.
 * Examples (each is a test in events.test.mjs, with PICA and Riviera Beach Club, alias "Riva"):
 *   placeNamed(places, "Pica (Port Melbourne Industrial Centre for the Arts)") → PICA
 *   placeNamed(places, ["Show 1", "Melbourne, Vic", "Riva"])                   → Riviera Beach Club
 *   placeNamed(places, "Picasso Bar")                                          → undefined
 */
export function placeNamed(places, names) {
  const key = (name) => plain(name).split(/[(,]/)[0].replace(/^the\s/, "").replace(/[^a-z0-9]+/g, " ").trim();
  const given = new Set([].concat(names ?? []).map(key));
  return places.find(({ venue, aliases = [] }) => [venue, ...aliases].some((name) => given.has(key(name))));
}

// The links on a source's page to its one-event pages: on its own host,
// asked for over https, each once. A source whose page is a JSON feed (feed)
// gives them as its "link" values, where each slash may be written "\/".
function eventLinks(html, pageUrl, source) {
  if (!source.eventPages) return [];
  const links = new Set();
  const link = source.feed ? /"link":"([^"]+)"/g : /<a\b[^>]*\bhref\s*=\s*["']([^"'#]+)["']/gi;
  for (const [, href] of html.matchAll(link)) {
    let url;
    try {
      url = new URL(decodeEntities(href).replaceAll("\\/", "/"), pageUrl);
    } catch {
      continue;
    }
    if (url.protocol === "http:") url.protocol = "https:";
    url.search = "";
    if (onSourceSite(source, url.toString()) && source.eventPages.test(url.pathname)) links.add(url.toString());
  }
  return [...links];
}

// The rest of a club's list, from the "next page" links on one page of it (source.nextPage): the same page with
// another query, so always the club's own host. The first page is never read twice.
function nextPages(html, source) {
  if (!source.nextPage) return [];
  const queries = [...html.matchAll(/href\s*=\s*["'](\?[^"'#]+)["']/gi)].map(([, href]) => decodeEntities(href));
  return [...new Set(queries)].filter((query) => source.nextPage.test(query) && !query.endsWith("_page=1")).map((query) => new URL(query, source.url).toString());
}

// The found events as the app wants them: inside the season, acts only,
// each night once, by date.
function actsInSeason(found) {
  // A source whose names say more than the act gives the act alone (source.actName).
  found = found.map((item) => (item.source.actName ? { ...item, event: { ...item.event, name: item.source.actName(item.event.name, item.place.venue) } } : item));
  const weeks = new Map();
  for (const { place, event } of found) {
    if (!inSeason(event.date)) continue;
    const key = `${place.venue}|${event.name.toLowerCase()}`;
    weeks.set(key, (weeks.get(key) ?? new Set()).add(Math.floor(Date.parse(event.date) / WEEK_MS)));
  }
  const seen = new Set();
  const acts = [];
  for (const { source, place, event, link } of found) {
    const key = `${place.venue}|${event.name.toLowerCase()}`;
    if (!inSeason(event.date) || PLACEHOLDER.test(event.name) || (!source.parties && isHouseNight(event.name, place.venue)) || weeks.get(key).size >= SERIES_WEEKS) continue;
    if (seen.has(`${key}|${event.date}`)) continue;
    seen.add(`${key}|${event.date}`);
    const artist = event.name.length > 200 ? event.name.slice(0, 199) + "…" : event.name;
    const times = event.startTime ? { startTime: event.startTime, ...(event.endTime ? { endTime: event.endTime } : {}) } : {};
    acts.push({ destination: place.destination, venue: place.venue, area: place.area, date: event.date, artist, link, ...(event.image ? { image: event.image } : {}), ...times });
  }
  return acts.sort((a, b) => a.date.localeCompare(b.date) || a.artist.localeCompare(b.artist));
}

// A club's own night, named after the club alone ("Mustache Bangkok", its nights with no act yet) or after the club
// and a weekday ("Zumana Monday" at Zumana Bali): not an act, even when only one or two of them fall in the season.
function isHouseNight(name, venue) {
  if (plain(name) === plain(venue)) return true;
  const [, club] = plain(name).match(/^(.+) (?:mon|tues|wednes|thurs|fri|satur|sun)day$/) ?? [];
  return club !== undefined && `${plain(venue)} `.startsWith(`${club} `);
}

// A name in small letters without accents, to compare it with another.
function plain(text) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

function inSeason(day) {
  return day >= SEASON.from && day <= SEASON.to;
}

// Runs task over items with at most limit running at once.
async function eachAtMost(limit, items, task) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await task(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
