// The header examples of readEvents and onSourceSite, and checkEvents run
// offline: the pages are saved in fixtures/, and fetch is replaced.
// Run: node --test services/link-reader/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkEvents, labelledItems, placeNamed, readEvents } from "./events.mjs";
import { clockOf, eventImage, eventTimes } from "./parse.mjs";
import { SOURCES, actAlone, actBeforeBar, onSourceSite } from "./event-sources.mjs";

const page = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const savaya = SOURCES.find((source) => source.venue === "Savaya");
const clubSeen = SOURCES.find((source) => source.venue === "CLUB SEEN");
const mustache = SOURCES.find((source) => source.venue === "Mustache Bangkok");
const superordinary = SOURCES.find((source) => source.venue === "Superordinary");
const timberYard = SOURCES.find((source) => source.url === "https://www.thetimberyard.com.au/events/upcoming-events");
const oasis = SOURCES.find((source) => source.venue === "OASIS Brisbane");
const untitled = SOURCES.find((source) => source.venue === "Untitled Group");

test("readEvents reads the Event on a saved Savaya night", () => {
  assert.deepEqual(readEvents(page("savaya-event.html")), [{ name: "PEGGY GOU", date: "2027-02-13", image: "https://cdn.prod.website-files.com/5fc4ae7214179129b5354a52/6afea999f59517af1893a1e8_270213_SAVAYA_LAW-OF-THE-JUNGLE_PEGGY-GOU-Generic_WEB-Main-Event.webp" }]);
});

test("readEvents reads the coming nights on saved Illuzion Phuket and Zouk lists", () => {
  const illuzion = readEvents(page("illuzion-events.html"));
  assert.equal(illuzion.length, 7);
  assert.deepEqual(illuzion[0], { name: "TIMMY TRUMPET", date: "2026-11-27", image: "https://www.illuzionphuket.com/wp-content/uploads/ninja-forms/6/2026_11_27_TIMMY-TRUMPET_IG_FEED.jpg", startTime: "21:00", endTime: "04:00" });
  const zouk = readEvents(page("zouk-events.html"));
  assert.equal(zouk.length, 10);
  assert.deepEqual(zouk[0], { name: "TGIW", date: "2026-11-25", image: "https://venueeventartist.com/imateq/event/200785/1097486/401216610020/1200SC0/401267792394.png" });
});

test("readEvents reads CLUB SEEN's list of coming nights, entities decoded, with no time from its placeholders", () => {
  const nights = readEvents(page("club-seen-events.html"));
  assert.equal(nights.length, 30);
  assert.deepEqual(nights[0], { name: "HERS | LADIES’ DAY", date: "2026-11-24" });
  assert.deepEqual(nights[29], { name: "O BEACH IBIZA", date: "2027-02-14", startTime: "12:00", endTime: "23:00" });
  // 00:00 to 23:59:59 and a start equal to its end are placeholders; O BEACH IBIZA's Sundays carry a real time.
  assert.deepEqual(nights.filter((night) => night.startTime).map((night) => `${night.name} ${night.startTime}-${night.endTime}`), Array(8).fill("O BEACH IBIZA 12:00-23:00"));
});

test("actBeforeBar keeps the act before the club's subtitle", () => {
  assert.equal(actBeforeBar("MAHMUT ORHAN | SEASON OPENING 2026"), "MAHMUT ORHAN");
  assert.equal(actBeforeBar("Rebeca Ark | Saturday 5 December 2026"), "Rebeca Ark");
  assert.equal(actBeforeBar("AFRODISE"), "AFRODISE");
  assert.equal(actBeforeBar("| NEW YEAR’S EVE"), "| NEW YEAR’S EVE");
});

test("readEvents finds nothing on Savaya's calendar, which only links to the nights", () => {
  assert.deepEqual(readEvents(page("savaya-calendar.html")), []);
});

test("readEvents reads a kind of Event inside a graph, decodes its name and skips one with no date", () => {
  const html =
    '<script type="application/ld+json">{"@graph":[{"@type":"MusicEvent","name":"Fisher &amp; Friends","startDate":"2027-03-13T22:00:00+08:00"},{"@type":"Event","name":"No date"}]}</script>';
  assert.deepEqual(readEvents(html), [{ name: "Fisher & Friends", date: "2027-03-13", startTime: "22:00" }]);
});

test("onSourceSite opens the source's own host over https and nothing else", () => {
  assert.equal(onSourceSite(savaya, "https://www.savaya.com/event-calendar/february-13-2027"), true);
  assert.equal(onSourceSite(savaya, "http://www.savaya.com/event-calendar"), false);
  assert.equal(onSourceSite(savaya, "https://whatsform.com/ek7dt5"), false);
});

test("checkEvents keeps acts in the window (from 25 Jan), with Savaya's doors time, leaves out house nights and placeholders, and survives a source that is down", async (t) => {
  const night = (name, date) => `<script type="application/ld+json">{"@type":"Event","name":"${name}","startDate":"${date}"}</script>`;
  const pages = {
    "https://www.savaya.com/event-calendar": page("savaya-calendar.html"),
    "https://www.savaya.com/event-calendar/january-31-2027": '<meta property="og:image" content="https://cdn.example/zamna.jpg"><div class="open-time">Doors Open at</div><div class="open-time">3:00 pm</div>' + night("ZAMNA", "Jan 31, 2027"),
    "https://www.savaya.com/event-calendar/february-13-2027": page("savaya-event.html"),
    "https://www.savaya.com/event-calendar/february-2-2027": night("SAVAYA TUESDAY", "Feb 02, 2027"),
    "https://www.savaya.com/event-calendar/february-9-2027": night("SAVAYA TUESDAY", "Feb 09, 2027"),
    "https://www.savaya.com/event-calendar/february-16-2027": night("SAVAYA TUESDAY", "Feb 16, 2027"),
    "https://www.savaya.com/event-calendar/february-6-2027": night("SPECIAL GUEST", "Feb 06, 2027"),
  };
  const opened = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    opened.push(url);
    if (!(url in pages)) throw new TypeError("fetch failed");
    return new Response(pages[url], { status: 200 });
  });
  const down = { venue: "Down Club", destination: "bali", area: "Canggu", url: "https://down.example/events" };

  const answer = await checkEvents([savaya, down]);

  assert.deepEqual(answer.events, [
    { destination: "bali", venue: "Savaya", area: "Uluwatu", date: "2027-01-31", artist: "ZAMNA", link: "https://www.savaya.com/event-calendar/january-31-2027", image: "https://cdn.example/zamna.jpg", startTime: "15:00", big: true },
    { destination: "bali", venue: "Savaya", area: "Uluwatu", date: "2027-02-13", artist: "PEGGY GOU", link: "https://www.savaya.com/event-calendar/february-13-2027", image: "https://cdn.prod.website-files.com/5fc4ae7214179129b5354a52/6afea999f59517af1893a1e8_270213_SAVAYA_LAW-OF-THE-JUNGLE_PEGGY-GOU-Generic_WEB-Main-Event.webp", big: true },
  ]);
  assert.deepEqual(answer.failed, [{ venue: "Down Club", reason: "unreadable", page: "https://down.example/events" }]);
  assert.ok(!opened.some((url) => url.includes("whatsform")), "opens no other host");
});

test("checkEvents reads a list's next pages, and every month of a feed, when the first page fails too", async (t) => {
  const calendar = "https://www.savaya.com/event-calendar";
  const zumana = SOURCES.find((source) => source.venue === "Zumana Bali");
  const feed = (data) => JSON.stringify({ success: true, data });
  const pages = {
    [calendar]: '<a href="/event-calendar/december-5-2026">5</a><a href="?48024150_page=2">Next</a><a href="?aa8a93a8_page=2">Next</a>',
    [`${calendar}?48024150_page=2`]: '<a href="/event-calendar/december-5-2026">5</a><a href="?48024150_page=1">Back</a>',
    [`${calendar}?aa8a93a8_page=2`]: '<a href="/event-calendar/march-13-2027">13</a><a href="?aa8a93a8_page=1">Back</a>',
    [`${calendar}/march-13-2027`]: '<script type="application/ld+json">{"@type":"Event","name":"FISHER","startDate":"Mar 13, 2027"}</script>',
    [zumana.also[0]]: feed([{ slug: "zm", title: "Zumana Monday", date: "2027-02-01" }, { slug: "hugel0302", title: "HUGEL", date: "2027-02-03" }]),
    [zumana.also[1]]: feed([]),
  };
  t.mock.method(globalThis, "fetch", async (url) => (url in pages ? new Response(pages[url], { status: 200 }) : new Response("", { status: 503 })));

  const answer = await checkEvents([savaya, zumana]);

  assert.deepEqual(answer.events.map((event) => [event.date, event.venue, event.artist]), [
    ["2027-02-03", "Zumana Bali", "HUGEL"],
    ["2027-03-13", "Savaya", "FISHER"],
  ]);
  assert.deepEqual(answer.failed, [{ venue: "Zumana Bali", reason: "unreadable", page: zumana.url }]);
});

test("checkEvents reads CLUB SEEN: O BEACH IBIZA on all three Sundays, and an act loses its subtitle", async (t) => {
  const extra = '<script type="application/ld+json">{"@type":"Event","name":"MAHMUT ORHAN | SEASON CLOSING 2027","startDate":"2027-02-26T14:00:00+07:00"}</script>';
  t.mock.method(globalThis, "fetch", async (url) =>
    url === "https://www.seenbeachclubsamui.com/events/" ? new Response(page("club-seen-events.html") + extra, { status: 200 }) : new Response("", { status: 404 }),
  );

  const answer = await checkEvents([clubSeen]);

  assert.deepEqual(answer.events.map((event) => `${event.date} ${event.artist}`), [
    "2027-01-31 O BEACH IBIZA", "2027-02-07 O BEACH IBIZA", "2027-02-14 O BEACH IBIZA", "2027-02-26 MAHMUT ORHAN",
  ]);
  assert.deepEqual(answer.events[3], {
    destination: "kohSamui", venue: "CLUB SEEN", area: "Chaweng", date: "2027-02-26", artist: "MAHMUT ORHAN", link: "https://www.seenbeachclubsamui.com/events/", startTime: "14:00", big: true,
  });
  assert.deepEqual(answer.failed, []);
});

test("checkEvents reports CLUB SEEN as unreadable when its page refuses the request", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("Method Not Allowed", { status: 405 }));
  const answer = await checkEvents([clubSeen]);
  assert.deepEqual(answer, { ...answer, events: [], failed: [{ venue: "CLUB SEEN", reason: "unreadable", page: clubSeen.url }] });
});

test("readEvents reads every night on Mustache Bangkok's saved tickets page, with its picture and times", () => {
  const nights = readEvents(page("mustache-tickets.html"));
  assert.equal(nights.length, 9);
  assert.deepEqual(nights[1], { name: "Rebeca Ark | Saturday 5 December 2026", date: "2026-12-05", image: "https://mustachebangkok.com/wp-content/uploads/2026/11/Mustache_Dec05_Rebeca_Ark_Square-1200x1254.png", startTime: "22:00", endTime: "03:30" });
  assert.equal(nights[8].date, "2027-01-16");
});

test("checkEvents reads Mustache Bangkok: an act loses its date, and one night named after the club is not an act", async (t) => {
  const night = (name, date) => `<script type="application/ld+json">{"@type":"MusicEvent","name":"${name}","startDate":"${date}T22:00:00+07:00"}</script>`;
  const extra = night("Marco Bailey | Friday 5 February 2027", "2027-02-05") + night("Mustache Bangkok | Saturday 6 February 2027", "2027-02-06");
  t.mock.method(globalThis, "fetch", async () => new Response(page("mustache-tickets.html") + extra, { status: 200 }));

  const answer = await checkEvents([mustache]);

  assert.deepEqual(answer.events, [
    { destination: "bangkok", venue: "Mustache Bangkok", area: "Silom", date: "2027-02-05", artist: "Marco Bailey", link: "https://mustachebangkok.com/tickets/", startTime: "22:00", big: true },
  ]);
  assert.deepEqual(answer.failed, []);
});

test("labelledItems keeps the items a venue labels as music, and nothing from a page without its labels", () => {
  const cards = labelledItems(page("superordinary-events.html"), superordinary.only);
  assert.deepEqual([...cards.matchAll(/<h3[^>]*>([^<]*)/g)].map(([, name]) => name), ["Sasha &amp; John Digweed", "Touch Bass 2027", "My Home Is The Rave – Brisbane"]);
  const only = { item: /<li>/, label: /<b>Music</ };
  assert.equal(labelledItems("<li>Gin<b>Other</b><li>DJ<b>Music</b>", only), "<li>DJ<b>Music</b>");
  assert.equal(labelledItems("<p>A new page</p>", only), "");
});

test("checkEvents reads Superordinary: music only, whatever its address, a past night left out by its date, and a market never opened", async (t) => {
  const night = (name, date) => `<script type="application/ld+json">{"@type":"Event","name":"${name}","startDate":"${date}T12:00:00.000Z","endDate":"${date}T12:00:00.000Z"}</script>`;
  const pages = {
    [superordinary.url]: page("superordinary-events.html").replaceAll("guitar-show-2026", "guitar-show-2027"),
    [`${superordinary.url}/sasha-john-digweed-2027`]: night("Sasha &amp; John Digweed", "2027-03-05"),
    [`${superordinary.url}/touch-bass-brisbane-2027`]: page("superordinary-touch-bass.html"),
    [`${superordinary.url}/my-home-is-the-rave-brisbane`]: night("My Home Is The Rave", "2026-02-14"),
  };
  const opened = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    opened.push(url);
    return url in pages ? new Response(pages[url], { status: 200 }) : new Response("", { status: 404 });
  });

  const answer = await checkEvents([superordinary]);

  const venue = { destination: "brisbane", venue: "Superordinary", area: "Hamilton" };
  assert.deepEqual(answer.events, [
    { ...venue, date: "2027-03-05", artist: "Sasha & John Digweed", link: "https://superordinary.com.au/events/sasha-john-digweed-2027", big: true },
    { ...venue, date: "2027-03-27", artist: "Touch Bass 2027", link: "https://superordinary.com.au/events/touch-bass-brisbane-2027",
      image: "https://pgudaf7reyjri2ss.public.blob.vercel-storage.com/touch-bass-brisbane-2027-lineup-800x800.webp" },
  ]);
  assert.deepEqual(answer.failed, []);
  assert.deepEqual(opened.sort(), Object.keys(pages).sort());
});

test("actAlone takes the presenter, country, tour, city, venue and date off a name, and nothing else", () => {
  assert.equal(actAlone("OASIS PRESENTS FISH56OCTAGON (UK) – Saturday, 30th January 2027"), "FISH56OCTAGON");
  assert.equal(actAlone("OASIS presents BEN HEMSLEY (BEBÉ) – Sunday 31st Janaury"), "BEN HEMSLEY (BEBÉ)");
  assert.equal(actAlone("CHICANE - 30 YEAR ANNIVERSARY TOUR @ IVY, SYDNEY", "Ivy"), "CHICANE");
  assert.equal(actAlone("Andre Soueid presents the 11:11 Tour - Ivy Sydney", "Ivy"), "Andre Soueid");
  assert.equal(actAlone("SWIM Australia 2027 (Live With Orchestra)"), "SWIM");
  assert.equal(actAlone("CAKE // Perth // An Evening With // The Ice Cream Factory // 18+"), "CAKE");
  assert.equal(actAlone("Intercell x Novel at White Bay Power Station", "White Bay Power Station"), "Intercell x Novel");
  assert.equal(actAlone("Charlie Sparks - Elektra"), "Charlie Sparks - Elektra");
  assert.equal(actAlone("Baby J (Sunset Set)", "Savaya"), "Baby J");
  assert.equal(actAlone("Retox Sessions proudly presents LATMUN at Baccarat", "Baccarat"), "LATMUN");
  assert.equal(actAlone("Ồn Ào presents Oppidan (UK) - Hà Nội"), "Oppidan");
  assert.equal(actAlone("FU (TKY) and Jadalareign (NYC) Live in Nokal", "Nokal"), "FU and Jadalareign");
  assert.equal(actAlone("DANGA: Live in Manila", "Nokal"), "DANGA");
  assert.equal(actAlone("Sydney"), "Sydney");
});

test("placeNamed finds the trip's venue under the name a page uses, and no other venue", () => {
  const places = [{ venue: "PICA" }, { venue: "Riviera Beach Club", aliases: ["Riva"] }];
  assert.equal(placeNamed(places, "Pica (Port Melbourne Industrial Centre for the Arts)"), places[0]);
  assert.equal(placeNamed(places, ["Show 1", "Melbourne, Vic", "Riva"]), places[1]);
  assert.equal(placeNamed(places, "Picasso Bar"), undefined);
});

test("checkEvents reads The Timber Yard's music and not its gin festival, and OASIS's guests and not its own cruises", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => new Response(page(url === oasis.url ? "oasis-events.json" : "timber-yard-upcoming.html"), { status: 200 }));
  const answer = await checkEvents([timberYard, oasis]);
  assert.deepEqual(answer.events.map((event) => `${event.date} ${event.venue}: ${event.artist}`), [
    "2027-02-06 The Timber Yard: Chicane",
    "2027-02-12 OASIS Brisbane: NICK WARREN",
    "2027-02-20 The Timber Yard: Charlie Sparks - Elektra",
    "2027-03-06 OASIS Brisbane: OASIS x Hennessy Block Party Vol 3",
  ]);
  assert.deepEqual(answer.failed, []);
});

test("checkEvents puts a promoter's shows at the trip's venues, keeps an act on three nights in a row, and the first source's link", async (t) => {
  const tour = (slug, year) => `<div role="listitem" class="upcoming_event"><a href="/events-tours/${slug}"></a><h6 class="event_date">07 March ${year}</h6></div>`;
  const night = (day) => `<div class="ticket_block"><div class="rich_text w-richtext"><h3>${day} Mar 2027</h3><h3>Sydney, NSW</h3><h3>Carriageworks</h3></div></div>`;
  const elsewhere = '<div class="ticket_block"><div class="rich_text w-richtext"><h3>4 Mar 2027</h3><h3>Auckland Domain</h3></div></div>';
  const pages = {
    [untitled.url]: tour("gorgoncity", 2027) + tour("fatboyslim", 2027) + tour("past", 2026),
    [`${untitled.url}/gorgoncity`]: page("untitled-gorgon-city.html"),
    [`${untitled.url}/fatboyslim`]: "<title>Events: Fatboy Slim — Australia 2027</title>" + night(5) + night(6) + night(7) + elsewhere,
  };
  t.mock.method(globalThis, "fetch", async (url) => (url in pages ? new Response(pages[url], { status: 200 }) : new Response("", { status: 404 })));
  // A venue's own source that answers last; it comes first in the list, so its link is kept.
  const own = { venue: "The Court", destination: "perth", area: "Northbridge", url: "https://court.example/events" };
  pages[own.url] = '<script type="application/ld+json">{"@type":"Event","name":"Gorgon City","startDate":"2027-03-07T14:00:00+08:00"}</script>';

  const answer = await checkEvents([own, untitled]);

  assert.deepEqual(answer.events.map((event) => `${event.date} ${event.venue}: ${event.artist}`), [
    "2027-03-05 Carriageworks: Fatboy Slim",
    "2027-03-05 The Timber Yard: Gorgon City",
    "2027-03-06 Carriageworks: Fatboy Slim",
    "2027-03-06 Greenwood Hotel: Gorgon City",
    "2027-03-07 Carriageworks: Fatboy Slim",
    "2027-03-07 The Court: Gorgon City",
  ]);
  assert.equal(answer.events[5].link, own.url);
  assert.deepEqual(answer.failed, []);
});

test("checkEvents finds Ivy in Fuzzy's list, and says which of The Timber Yard's two pages failed", async (t) => {
  const fuzzy = SOURCES.find((source) => source.venue === "Fuzzy");
  const listing = SOURCES.find((source) => source.url === "https://concerts50.com/venues/australia/port-melbourne/the-timber-yard");
  t.mock.method(globalThis, "fetch", async (url) =>
    url === listing.url ? new Response("", { status: 403 }) : new Response(page(url === fuzzy.url ? "fuzzy-events.html" : "timber-yard-upcoming.html"), { status: 200 }),
  );
  const answer = await checkEvents([timberYard, fuzzy, listing]);
  assert.deepEqual(answer.events.map((event) => `${event.date} ${event.venue}: ${event.artist}`), [
    "2027-01-30 Ivy: BENNY BENASSI & FEDDE LE GRANDE",
    "2027-02-06 The Timber Yard: Chicane",
    "2027-02-20 The Timber Yard: Charlie Sparks - Elektra",
  ]);
  assert.deepEqual(answer.failed, [{ venue: "The Timber Yard", reason: "unreadable", page: listing.url }]);
});

test("eventImage takes a list, an ImageObject with a relative url, and refuses http", () => {
  assert.equal(eventImage(["https://cdn.example/a.png"], "https://club.example/events"), "https://cdn.example/a.png");
  assert.equal(eventImage({ "@type": "ImageObject", url: "/b.jpg" }, "https://club.example/events"), "https://club.example/b.jpg");
  assert.equal(eventImage("http://cdn.example/c.jpg", "https://club.example/events"), undefined);
});

test("clockOf reads the club's own clock and never converts it", () => {
  assert.equal(clockOf("2027-02-07T22:30:00+07:00"), "22:30");
  assert.equal(clockOf("11/27/2026 10:00 pm"), "22:00");
  assert.equal(clockOf("12:00 am"), "00:00");
  assert.equal(clockOf("2027-02-07T12:00:00Z"), undefined);
  assert.equal(clockOf("2026-11-25"), undefined);
});

test("eventTimes keeps a night past midnight and drops the clubs' placeholders", () => {
  assert.deepEqual(eventTimes("2026-11-27T21:00:00+07:00", "2026-11-28T04:00:00+07:00"), { startTime: "21:00", endTime: "04:00" });
  assert.deepEqual(eventTimes("2026-11-24T00:00:00+07:00", "2026-11-24T23:59:59+07:00"), {});
  assert.deepEqual(eventTimes("2027-02-07T12:00:00+07:00", "2027-02-07T12:00:00+07:00"), {});
  assert.deepEqual(eventTimes("2027-02-05T12:00:00+07:00", "2027-02-07T23:00:00+07:00"), { startTime: "12:00" });
  assert.deepEqual(eventTimes("10:00 pm"), { startTime: "22:00" });
});

// ---- Asia, added 1 Dec 2026 ----

test("checkEvents opens the nights a JSON feed links to, on the source's own site only", async (t) => {
  const armania = SOURCES.find((source) => source.feed);
  const night = "https://www.barfunkphuket.com/events/david-penn-at-armania-phuket-2/";
  const links = [night, "https://www.barfunkphuket.com/menu/", "https://evil.example/events/x/"];
  const pages = {
    [armania.url]: JSON.stringify(links.map((link) => ({ link }))).replaceAll("/", "\\/"),
    [night]: page("barfunk-david-penn.html").replace("18. December 2026", "18. February 2027"),
  };
  const opened = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    opened.push(url);
    return new Response(pages[url], { status: 200 });
  });
  const answer = await checkEvents([armania]);
  assert.deepEqual(opened, [armania.url, night]);
  assert.deepEqual(answer.events, [{ destination: "phuket", venue: "Armania Phuket", area: "Patong", date: "2027-02-18", artist: "DAVID PENN", link: night, big: true }]);
  assert.deepEqual(answer.failed, []);
});

test("checkEvents keeps a party named after itself, finds Yona by a title, and reads a list that starts past 512 KB", async (t) => {
  t.mock.method(Date, "now", () => Date.UTC(2026, 11, 1, 12)); // Half Moon's titles have no year.
  const halfMoon = SOURCES.find((source) => source.venue === "Half Moon Festival");
  const phuketNet = SOURCES.find((source) => source.venue === "Phuket.net");
  const samui = SOURCES.find((source) => source.venue === "Koh Samui Travel Hub");
  const pages = {
    [halfMoon.url]: page("half-moon-dates.html").replace("2nd DEC", "13th FEB"),
    [phuketNet.url]: page("phuket-net-events.html").replaceAll("12-12-2026", "12-02-2027"),
    [samui.url]: " ".repeat(600 * 1024) + page("samui-travel-hub-events.html"),
  };
  t.mock.method(globalThis, "fetch", async (url) => new Response(pages[url] ?? "", { status: url in pages ? 200 : 404 }));
  const answer = await checkEvents([halfMoon, phuketNet, samui]);
  assert.deepEqual(answer.events.map((event) => `${event.date} ${event.venue}: ${event.artist}`), [
    "2027-02-12 Yona Beach Club: Afrodise",
    "2027-02-13 Half Moon Festival: Half Moon Festival",
    "2027-02-26 Stayfly: Awakenest Festival",
  ]);
  // Half Moon's 2027 page is not there yet; its 2026 page still counts.
  assert.deepEqual(answer.failed, [{ venue: "Half Moon Festival", reason: "unreadable", page: "https://www.halfmoonfestival.com/2027-dates" }]);
});

test("Asia's venues are found under the names the pages use", () => {
  const names = {
    "Baligasm (january)": ["Savaya Bali: Savaya", "Desa Kitsune: Desa Kitsuné", "El Kabron Bali: El Kabron", "Cafe del Mar Bali: Café del Mar Bali"],
    "Techno Airlines (bangkok 2027-01)": ["Æther BKK: AETHER", "Onyx Bangkok: ONYX Bangkok", "Baccarat Bangkok: Baccarat", "Bar Temp.: Bar Temp."],
    "Phuket.net": ["Illuzion, Patong: Illuzion Phuket", "Xana Beach, Bangtao: XANA Beach Club", "Café del Mar Phuket, Kamala: Café del Mar Phuket"],
    "Goabase": ["Waterfall: Waterfall Party"],
  };
  for (const [source, pairs] of Object.entries(names)) {
    const { places } = SOURCES.find(({ venue }) => venue === source);
    for (const pair of pairs) assert.equal(placeNamed(places, pair.split(": ")[0])?.venue, pair.split(": ")[1]);
    assert.equal(placeNamed(places, "Culture Cafe"), undefined);
  }
});
// ---- end of Asia, added 1 Dec 2026 ----

// ---- Vietnam, added 1 Dec 2026 ----
test("checkEvents reads APLUS Saigon's feed as JSON, keeps a night posted twice once, and reports the feed when it answers with a page", async (t) => {
  const aplus = SOURCES.find((source) => source.venue === "APLUS Saigon");
  const feed = JSON.parse(page("aplus-saigon-events.json"));
  const night = { name: "TUNGEVAAG | A+ GLOBAL", startTime: "2027-02-19 21:00:00", endTime: null, imageUrl: null, status: "DRAFT" };
  feed.data.items.push(night, { ...night, id: 99 });
  const asked = [];
  t.mock.method(globalThis, "fetch", async (url, init) => (asked.push(init.headers.accept), new Response(JSON.stringify(feed), { status: 200 })));
  const answer = await checkEvents([aplus]);
  assert.deepEqual(asked, ["application/json"]);
  assert.deepEqual(answer.events, [
    { destination: "hoChiMinhCity", venue: "APLUS Saigon", area: "Cau Ong Lanh", date: "2027-02-19", artist: "TUNGEVAAG", link: "https://aplussaigon.com/tickets", startTime: "21:00", big: true },
  ]);

  t.mock.method(globalThis, "fetch", async () => new Response("<!doctype html><title>Maintenance</title>", { status: 200 }));
  assert.deepEqual((await checkEvents([aplus])).failed, [{ venue: "APLUS Saigon", reason: "unreadable", page: "https://aplussaigon.com/api/events" }]);
});

test("checkEvents puts Techno Airlines' Hanoi rows at Unmute, the trip's venue, and nowhere else: Bakey is a Big night", async (t) => {
  const january = SOURCES.find((source) => source.venue === "Techno Airlines (hanoi 2027-01)");
  // A row at Mirage, which the trip does not list, moved into the season.
  const html = page("techno-airlines-hanoi.html").replace("<b>22</b>", "<b>30</b>");
  t.mock.method(globalThis, "fetch", async () => new Response(html, { status: 200 }));
  const answer = await checkEvents([january]);
  assert.deepEqual(answer.events, [
    { destination: "hanoi", venue: "Unmute", area: "Hoan Kiem", date: "2027-01-29", artist: "Unmute with Bakey", link: "https://www.technoairlines.com/event/unmute-with-bakey-unmute-2027-01-29", startTime: "22:00", big: true },
  ]);
  assert.equal(placeNamed(january.places, "Lưu Bar"), undefined);
  assert.equal(placeNamed(SOURCES.find((source) => source.venue === "Techno Airlines (hoChiMinhCity 2027-01)").places, "Lưu Bar")?.venue, "Luu Bar");
});
// ---- end of Vietnam, added 1 Dec 2026 ----

// ---- The Philippines, added 13 Dec 2026 ----
test("checkEvents reads Octopus's shop and UNKNWN's parties at Puerta Real Gardens only; a shop that lost its data fails alone", async (t) => {
  const octopus = SOURCES.find((source) => source.venue === "Octopus");
  const unknwn = SOURCES.find((source) => source.venue === "UNKNWN");
  const shop = page("helixpay-octopus.html").replace('"date":"2026-12-19"', '"date":"2027-02-20"');
  const parties = '<script>\n merchant: {"events":[{"id":1,"name":"Unknwn 11 years","location":"Puerta real gardens","date":"2027-02-06","start_time":"1pm"},{"id":2,"name":"UNKNWN","location":"TBA","date":"2027-02-20","start_time":"9pm"}]},\n</script>';
  t.mock.method(globalThis, "fetch", async (url) => new Response(url.startsWith("https://unknwn.life/") ? parties : shop, { status: 200 }));
  assert.deepEqual((await checkEvents([octopus, unknwn])).events, [
    { destination: "manila", venue: "Puerta Real Gardens", area: "Intramuros", date: "2027-02-06", artist: "Unknwn 11 years", link: "https://unknwn.life/", startTime: "13:00" },
    { destination: "manila", venue: "Octopus", area: "Poblacion", date: "2027-02-20", artist: "ANGEMI", link: "https://octopusmakati.helixpay.ph/products/pre-sale-tickets-for-angemi",
      image: "https://cdn.helixpay.ph/images/products/43527/140b2fa9_d457_4cb1_964a_57178eaa978d.webp", startTime: "21:00", big: true },
  ]);

  t.mock.method(globalThis, "fetch", async (url) => new Response(url.startsWith("https://unknwn.life/") ? parties : "<!doctype html><title>Octopus Makati</title>", { status: 200 }));
  const answer = await checkEvents([octopus, unknwn]);
  assert.deepEqual(answer.failed, [{ venue: "Octopus", reason: "unreadable", page: "https://octopusmakati.helixpay.ph/" }]);
  assert.equal(answer.events.length, 1);
});

test("checkEvents reads Nokal's own Event data with each night's poster and times, and leaves out its house nights", async (t) => {
  const nokal = SOURCES.find((source) => source.url === "https://nokal.ph/");
  const event = (name, day, image) => ({ "@type": "Event", name, startDate: `${day}T22:00:00+08:00`, endDate: "2027-02-20T04:00:00+08:00", ...(image ? { image } : {}) });
  const graph = [event("Pam Anantr live at Nokal Discotheque", "2027-02-19", "https://nokal.ph/media/posters/2027-02-19-pam.jpeg"), event("Nokal Saturday", "2027-02-20")];
  t.mock.method(globalThis, "fetch", async () => new Response(`<script type="application/ld+json">${JSON.stringify({ "@graph": graph })}</script>`, { status: 200 }));
  assert.deepEqual((await checkEvents([nokal])).events, [
    { destination: "manila", venue: "Nokal", area: "Legazpi Village", date: "2027-02-19", artist: "Pam Anantr live at Nokal Discotheque", link: "https://nokal.ph/",
      image: "https://nokal.ph/media/posters/2027-02-19-pam.jpeg", startTime: "22:00", endTime: "04:00", big: true },
  ]);
});

test("checkEvents puts Techno Airlines' Makati rows at Apotheka", async (t) => {
  const january = SOURCES.find((source) => source.venue === "Techno Airlines (makati 2027-01)");
  t.mock.method(globalThis, "fetch", async () => new Response(page("techno-airlines-makati.html").replace("<b>20</b>", "<b>29</b>"), { status: 200 }));
  assert.deepEqual((await checkEvents([january])).events, [
    { destination: "manila", venue: "Apotheka", area: "Poblacion", date: "2027-01-29", artist: "Irie Sunday: 16 Year Irieversary",
      link: "https://www.technoairlines.com/event/irie-sunday-16-year-irieversary-apotheka-2026-12-20", startTime: "18:00" },
  ]);
});
// ---- end of the Philippines, added 13 Dec 2026 ----
