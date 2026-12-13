// The header examples of the list readers in event-lists.mjs, each against
// its club's page as saved on 23 Nov 2026. None lists February or March 2027
// yet, so each test checks what the page holds now.
// Run: node --test services/link-reader/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as lists from "./event-lists.mjs";

const page = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const now = Date.UTC(2026, 10, 23, 12);
// Count, first and last date, and one night the page holds.
const reads = (nights, count, from, to, one) => {
  const dates = nights.map((n) => n.date).sort();
  assert.deepEqual([nights.length, dates[0], dates.at(-1)], [count, from, to]);
  assert.ok(nights.some((n) => JSON.stringify(n) === JSON.stringify(one)), `has ${JSON.stringify(one)}`);
};

test("Café del Mar Phuket: 29 nights, the date read month first and checked day first, each with its start", () => {
  const nights = lists.readCafeDelMarPhuket(page("cafe-del-mar-phuket-events.html"), "https://phuket.cafedelmar.com/events");
  reads(nights, 29, "2026-11-25", "2027-05-31",
    { name: "CARL COX B2B NIC FANCIULLI", date: "2027-01-03", link: "https://phuket.cafedelmar.com/events/carl-cox-jan2027", startTime: "14:00" });
  assert.ok(nights.every((night) => night.startTime && !night.endTime));
});

test("CÉ LA VI: the Club Lounge nights only, not the dinners", () => {
  reads(lists.readCeLaVi(page("ce-la-vi-home.html"), "https://sg.celavi.com/"), 3, "2026-11-28", "2026-12-31",
    { name: "CÉ LA VI Pres. Fabio Neural", date: "2026-11-28", link: "https://sg.celavi.com/events/ce-la-vi-pres-fabio-neural",
      image: "https://cdn.prod.website-files.com/698c1624c29ff5d3d3ca21d6/6ae85e966bf9155e11c415f7_Fabio%20Neural_28Nov%2726_Web.jpg" });
});

test("Klymax: this week's one night", () => {
  assert.deepEqual(lists.readKlymax(page("klymax-home.html"), "https://klymax.co/"), [
    { name: "Running Hot, Camilo Miranda", date: "2026-12-04", link: "https://klymax.co/events/klymax-running-hot-camilo-miranda", startTime: "22:00" },
    { name: "Live at Klymax: OFFSCRIPT", date: "2026-12-11", link: "https://klymax.co/events/live-at-klymax-offscript", startTime: "21:00" },
    { name: "Bali 1928: Live Score Cinema", date: "2026-12-13", link: "https://klymax.co/events/bali-1928-live-score", startTime: "20:00" },
  ]);
});

test("Café del Mar Bali: the coming night and the past ones in the same shape", () => {
  reads(lists.readCafeDelMarBali(page("cafe-del-mar-bali-whats-on.html"), "https://www.cafedelmarbali.co.id/whats-on"), 18, "2023-05-01", "2026-12-31",
    { name: "NEW YEARS EVE 2026", date: "2026-12-31", image: "https://www.cafedelmarbali.co.id/reserve/assets/images/events/event_square_1792567873_6ad86a41d5753.jpg" });
});

test("Desa Kitsuné: the year comes from the weekday", () => {
  assert.deepEqual(lists.readDesaKitsune(page("desa-kitsune-events.html"), "https://desakitsune.com/events", now), [
    { name: "FRIENDSGIVING", date: "2026-11-26" },
    { name: "INA RÉ 2ND ANNIVERSARY", date: "2026-12-03" },
    { name: "ÂME DJ", date: "2026-12-31" },
  ]);
});

test("Full Moon Party: one row per party", () => {
  reads(lists.readFullMoonParty(page("full-moon-party-schedules.html")), 16, "2026-11-24", "2027-12-31", { name: "Full Moon Party", date: "2027-02-22" });
});

test("Potato Head and Marquee: the feeds their pages load, with their times", () => {
  assert.deepEqual(lists.readPotatoHead(page("potato-head-music.json"), "https://seminyak.potatohead.co/api/cached/experiences?type=Event&categories=music"), [
    { name: "Live at Klymax: OFFSCRIPT", date: "2026-12-11", link: "https://seminyak.potatohead.co/experience/live-at-klymax-offscript",
      image: "https://cdn.potatohead.co/139_KLYMAX_OFFSCRIPT_LIVE_AT_KLYMAX_AUG_2026_1920x1080_WEB_4_dd0f32d092.jpg", startTime: "21:00", endTime: "03:00" },
    { name: "NYE 2026", date: "2026-12-31", link: "https://seminyak.potatohead.co/experience/new-years-eve",
      image: "https://cdn.potatohead.co/New_Year_Eve_NYE_2026_Potato_Head_16x9_65b55abc14.jpg", startTime: "16:00", endTime: "02:00" },
  ]);
  reads(lists.readMarquee(page("marquee-events.json"), "https://taogroup.com/wp-json/wp/v2/events"), 11, "2026-11-27", "2026-12-31",
    { name: "HOLY PRIEST", date: "2026-11-27", link: "https://taogroup.com/event/27-11-26-holy-priest-marquee-singapore/", startTime: "22:00" });
  assert.deepEqual(lists.readMarquee("[]"), []);
  assert.equal(lists.readMarquee("<html>"), null);
});

test("Savaya: a night's start from \"Doors Open at\" on its own page, never from the footer's opening hours", () => {
  assert.deepEqual(lists.readDoorsOpen(page("savaya-hugel-event.html")), { startTime: "15:00" });
  assert.deepEqual(lists.readDoorsOpen(page("savaya-event.html")), {});
  assert.deepEqual(lists.readDoorsOpen("<div>Saturday: 3:00PM - Close</div>"), {});
});

test("Zumana Bali: one month of its feed, an empty month, and a page that is not the feed", () => {
  const image = "https://hub.zumanabali.com/storage/454/270203_ZUMANA_PARTY_ANIMALS_HUGEL_WEB-Event-Listing_V1.webp";
  const february = JSON.stringify({ success: true, data: [{ slug: "hugel0302", title: "HUGEL", date: "2027-02-03", image }], hasMore: false });
  const url = "https://zumanabali.com/api/events?year=2027&month=2&page=1&load=50";
  assert.deepEqual(lists.readZumana(february, url), [{ name: "HUGEL", date: "2027-02-03", link: "https://zumanabali.com/events/hugel0302", image }]);
  assert.deepEqual(lists.readZumana('{"success":true,"data":[],"hasMore":false}', url), []);
  assert.equal(lists.readZumana("<html>", url), null);
});

// ---- Australia (each page as saved on 1 Dec 2026) ----

test("Roundhouse: the large card and the small ones, the year from the weekday, and not a weekly card with no date", () => {
  const url = "https://www.arc.unsw.edu.au/roundhouse/whats-on";
  const shows = lists.readRoundhouse(page("roundhouse-whats-on.html"), url, Date.UTC(2026, 11, 1, 12));
  assert.deepEqual(shows.map((show) => `${show.date} ${show.name}`), ["2027-02-05 PALEFACE SWISS", "2027-02-06 DRAMA | 18+"]);
  assert.equal(shows[0].link, "https://www.arc.unsw.edu.au/roundhouse/events/paleface-swiss");
  assert.equal(shows[0].image, "https://www.arc.unsw.edu.au/generated/600-300/pfs-moshtix-650x300-jpg.jpg?1784978183");
  assert.equal(lists.readRoundhouse('<article class="card"><h3 class="card-title">Free Pool Monday</h3></article>', url, now), null);
});

test("PICA: each coming card's date, name and picture, and a page with no dated card", () => {
  const url = "https://pica.melbourne/events";
  assert.deepEqual(lists.readPica(page("pica-events.html"), url), [
    { name: "FKJ", date: "2027-02-26", image: "https://framerusercontent.com/images/Fs7HY3c9nm1ZAIujvFZid2TczwI.jpg?width=3300&height=3300" },
    { name: "UNDERWORLD: CRAZY CRAZY TOUR", date: "2027-03-06", image: "https://framerusercontent.com/images/cCXjy0dlvogG8MeMd6t5z50.jpg?width=1440&height=1440" },
  ]);
  assert.equal(lists.readPica('<div data-framer-name="Artwork"></div><h3>A past night</h3>', url), null);
});

test("Fuzzy: each poster with the parts of its place, with and without Sydney", () => {
  const url = "https://fuzzy.com.au/events/";
  const [benny, greenVelvet] = lists.readFuzzy(page("fuzzy-events.html"), url);
  assert.deepEqual(benny, { name: "BENNY BENASSI & FEDDE LE GRANDE", date: "2027-01-30", link: "https://fuzzy.com.au/events/benny_fedde/",
    image: "https://fuzzy.com.au/wp-content/uploads/sites/3/2026/11/Screenshot-2026-11-23-at-5.35.01-pm.png", place: ["ivy Sydney", "ivy"] });
  assert.deepEqual(greenVelvet.place, ["Gadigal", "ivy Sydney", "Gadigal", "ivy"]);
  assert.equal(lists.readFuzzy("<h1>Events</h1>", url), null);
});

test("Concerts50: a venue's shows with no picture, not a cancelled one; none listed is []", () => {
  const url = "https://concerts50.com/venues/australia/sydney/ivy-sydney";
  const html = page("concerts50-ivy.html");
  const [andreSoueid, guyJ, sebastienLeger] = lists.readConcerts50(html, url);
  assert.deepEqual(guyJ, { name: "Return to Rio Presents GUY J", date: "2027-02-21", link: "https://concerts50.com/show/guy-j-in-sydney-tickets-feb-21-2027", startTime: "15:00" });
  assert.deepEqual(lists.readConcerts50(html.replace("EventScheduled", "EventCancelled"), url), [guyJ, sebastienLeger]);
  assert.equal(andreSoueid.startTime, "21:00");
  assert.deepEqual(lists.readConcerts50(html.replaceAll("MusicEvent", "Place"), url), []);
  assert.equal(lists.readConcerts50("<title>Page not found</title>", url), null);
});

test("Concerts50: a name in parts is read from the part that names the show's performer", () => {
  const url = "https://concerts50.com/venues/australia/sydney/ivy-sydney";
  const html = page("concerts50-ivy.html");
  assert.equal(lists.readConcerts50(html, url)[2].name, "Sebastien Leger");
  const unnamed = lists.readConcerts50(html.replace("Sébastien Léger", "Someone Else"), url)[2];
  assert.equal(unnamed.name, "Rio | Sebastien Leger");
});

test("Untitled Group: one show per ticket block, with the lines that hold its venue, and a date with dots", () => {
  const url = "https://untitledgroup.com.au/events-tours/gorgoncity";
  const html = page("untitled-gorgon-city.html");
  const shows = lists.readUntitled(html, url);
  assert.deepEqual(shows.map((show) => show.date), ["2027-03-05", "2027-03-06", "2027-03-07"]);
  assert.equal(shows[0].name, "Gorgon City — Australia 2027");
  assert.ok(shows[0].image && shows[0].place.includes("The Timber Yard"));
  assert.equal(lists.readUntitled(html.replace("Fri 5 Mar 2027", "29.01.2027"), url)[0].date, "2027-01-29");
  assert.equal(lists.readUntitled("<title>Events</title>", url), null);
});

test("Techno Airlines: one month's rows, each with its venue and start; an empty month is [], an unreadable one null", () => {
  const url = "https://www.technoairlines.com/events/perth/2027-03";
  const html = page("techno-airlines-perth.html");
  reads(lists.readTechnoAirlines(html, url), 3, "2027-03-05", "2027-03-14",
    { name: "Glitterbox Perth 2027", date: "2027-03-14", link: "https://www.technoairlines.com/event/glitterbox-perth-2027-port-beach-brewery-2027-03-14", startTime: "16:00", place: "Port Beach Brewery" });
  assert.deepEqual(lists.readTechnoAirlines("<title>Techno Events in Perth in June 2027 | Techno Airlines</title>", url), []);
  assert.equal(lists.readTechnoAirlines(html.replaceAll("tev-row", "row"), url), null);
});

test("The Events Calendar: OASIS's feed, with its venue; an empty feed and a page that is not the feed", () => {
  const url = "https://oasiscruising.com.au/wp-json/tribe/events/v1/events";
  const { link, image, ...nickWarren } = lists.readEventsCalendar(page("oasis-events.json"), url).find((show) => show.date === "2027-02-12");
  assert.match(link, /^https:\/\/oasiscruising\.com\.au\/event\//);
  assert.match(image, /\.avif$/);
  assert.deepEqual(nickWarren, { name: "Oasis presents NICK WARREN (UK) – Friday Night 12th February 2027", date: "2027-02-12", startTime: "19:00", endTime: "23:30", place: "Oasis" });
  assert.deepEqual(lists.readEventsCalendar('{"events":[]}', url), []);
  assert.equal(lists.readEventsCalendar("<html>", url), null);
});

test("Riviera Beach Club: one show per card, and a page with no card", () => {
  assert.deepEqual(lists.readRiviera(page("riviera-events.html")), [{ name: "JOSH BAKER", date: "2027-02-14" }, { name: "SKY DISCO", date: "2027-03-07" }]);
  assert.equal(lists.readRiviera("<h4>LIVE MUSIC & EVENTS</h4>"), null);
});

// ---- Asia, added 1 Dec 2026 ----

test("Baligasm: a month's cards, with the year from the address; an empty month is [], another page null", () => {
  const url = "https://baligasm.com/events/january-2027";
  reads(lists.readBaligasm(page("baligasm-january-2027.html"), url), 2, "2027-01-26", "2027-01-31",
    { name: "JUNO", date: "2027-01-26", link: "https://baligasm.com/event/desa-kitsune-juno-jan-2027", startTime: "20:00", place: "Desa Kitsuné" });
  assert.deepEqual(lists.readBaligasm("<p>Nothing is listed for March 2027 yet.</p>", url), []);
  assert.equal(lists.readBaligasm("<p>Bali</p>", url), null);
});

test("Phuket.net: each event's hours and place, and the club its title names when the place is a pier", () => {
  const url = "https://www.phuket.net/events/";
  const [afrodise, carlyWilford] = lists.readPhuketNet(page("phuket-net-events.html"), url);
  assert.equal(afrodise.date, "2026-12-12");
  assert.deepEqual(afrodise.place, ["Patong Boat Pier, Patong", "Afrodise", "Yona Beach Club"]);
  assert.deepEqual(carlyWilford, { name: "Carly Wilford at Armania Phuket", date: "2026-12-16", link: "https://www.phuket.net/events/carly-wilford-armania-phuket/",
    startTime: "22:00", endTime: "04:00", place: ["Armania Phuket, Patong", "Carly Wilford", "Armania Phuket"] });
  assert.equal(lists.readPhuketNet("<li>Events</li>", url), null);
});

test("Retox Sessions: each event with its place, and a page with none", () => {
  const url = "https://retoxsessions.com/all-events/";
  reads(lists.readRetoxSessions(page("retox-sessions-events.html"), url), 2, "2026-02-14", "2026-05-27",
    { name: "Retox Sessions presents Baby J at Sphere Hall", date: "2026-05-27", link: "https://retoxsessions.com/events/retox-sessions-presents-baby-j-sphere-hall/", place: "Sphere Hall (5th Floor Emsphere)" });
  assert.equal(lists.readRetoxSessions("<h1>All events</h1>", url), null);
});

test("Mixmag Asia: a post for one night, and not one for three days", () => {
  const url = "https://mixmag.asia/events/thailand";
  assert.deepEqual(lists.readMixmagAsia(page("mixmag-asia-thailand.html"), url), [
    { name: "Bar Temp. presents Lazberry", date: "2026-08-02", link: "https://mixmag.asia/read/bangkok-bar-temp-presents-lazberry-events", place: ["Bar Temp.", "Lazberry"] },
  ]);
  assert.equal(lists.readMixmagAsia("<h1>Events</h1>", url), null);
});

test("Barfunk: the act and the day on one night's page, and a page with no day", () => {
  const html = page("barfunk-david-penn.html");
  assert.deepEqual(lists.readBarfunkNight(html), [{ name: "DAVID PENN at Armania Phuket", date: "2026-12-18" }]);
  assert.equal(lists.readBarfunkNight(html.replace("18. December 2026", "Soon")), null);
});

test("Zamna: its Phuket festival's facts, and a page with no date", () => {
  const html = page("zamna-phuket.html");
  assert.deepEqual(lists.readZamna(html), [{ name: "Zamna Phuket", date: "2027-01-29", startTime: "16:00", place: "Yeden Gardens" }]);
  assert.equal(lists.readZamna(html.replace("Jan 29, 2027", "Soon")), null);
});

test("Zouk: each card's night, with the day from its address, and not a day that does not exist", () => {
  const url = "https://zoukgroup.com/singapore/events/";
  const html = page("zouk-cards.html");
  const { image, ...kaskade } = lists.readZouk(html, url).find((night) => night.name === "KASKADE");
  assert.match(image, /^https:\/\/venueeventartist\.com\/.+\.png$/);
  assert.deepEqual(kaskade, { name: "KASKADE", date: "2026-12-18", link: "https://zoukgroup.com/singapore/zouk/event/EVE109748600020261218/kaskade/" });
  assert.deepEqual(lists.readZouk(html.replaceAll("20261218", "20261318"), url).map((night) => night.name), ["TGIW"]);
  assert.equal(lists.readZouk("<h1>Events</h1>", url), null);
});

test("Half Moon Festival: each coming party on its first day, with the year from today's date", () => {
  const url = "https://www.halfmoonfestival.com/2026-dates";
  const today = Date.UTC(2026, 11, 1, 12);
  const html = page("half-moon-dates.html");
  assert.deepEqual(lists.readHalfMoon(html, url, today), [
    { name: "Half Moon Festival", date: "2026-12-02" },
    { name: "Half Moon Festival", date: "2026-12-16" },
  ]);
  assert.equal(lists.readHalfMoon(html.replace("2nd DEC", "13th FEB"), url, today)[0].date, "2027-02-13");
  assert.equal(lists.readHalfMoon("<h1>Half Moon</h1>", url, today), null);
});

test("Koh Samui Travel Hub: an entry's first day and what may be its venue, and not one dated TBA", () => {
  const url = "https://www.kohsamuitravelhub.com/events/";
  const [jungle, awakenest, ...rest] = lists.readSamuiTravelHub(page("samui-travel-hub-events.html"), url);
  assert.deepEqual([jungle.name, jungle.date, jungle.place[0]], ["Jungle Experience Koh Phangan", "2026-11-23", "Jungle Experience Venue, Baan Tai, Koh Phangan"]);
  assert.deepEqual(awakenest, { name: "Awakenest Festival", date: "2027-02-26", link: "https://www.kohsamuitravelhub.com/events/awakenest-festival/",
    place: ["Awakenest", "Stayfly, Koh Phangan, Surat Thani", "Awakenest Festival"] });
  assert.deepEqual(rest, []);
  assert.equal(lists.readSamuiTravelHub("<h1>Events</h1>", url), null);
});

test("Waterfall Party: the act or the party's own name, and the island's day for a late UTC start", () => {
  const url = "https://api.waterfallpartykohphangan.com/events";
  const json = page("waterfall-events.json");
  const nights = lists.readWaterfall(json, url);
  assert.deepEqual(nights.map(({ name, date }) => `${date} ${name}`), ["2026-12-09 Noel Holler & VIMA", "2027-01-20 Waterfall Festival"]);
  assert.equal(nights[0].link, "https://waterfallpartykohphangan.com/events/waterfall-festival-noel-holler-vima");
  assert.match(nights[0].image, /^https:\/\/api\.waterfallpartykohphangan\.com\//);
  assert.equal(lists.readWaterfall(json.replace("2027-01-20T14:00", "2027-02-10T18:00"), url)[1].date, "2027-02-11");
  assert.deepEqual(lists.readWaterfall("[]", url), []);
  assert.equal(lists.readWaterfall("<html>", url), null);
});

test("Goabase: a party with its own hours and what its name may hold; an empty list and a page that is not the feed", () => {
  const url = "https://www.goabase.net/api/party/json/?country=TH&limit=200";
  reads(lists.readGoabase(page("goabase-thailand.json"), url), 2, "2026-12-19", "2027-01-06",
    { name: "Sola Luna at Waterfall", date: "2027-01-06", link: "https://www.goabase.net/party/sola-luna-at-waterfall/118718", startTime: "21:00", endTime: "13:00", place: ["Sola Luna", "Waterfall"] });
  assert.deepEqual(lists.readGoabase('{"partylist":[]}', url), []);
  assert.equal(lists.readGoabase("<html>", url), null);
});
// ---- end of Asia, added 1 Dec 2026 ----

// ---- Vietnam, added 1 Dec 2026 ----
test("APLUS Saigon: every night in its feed, DRAFT or not, linked to its tickets page; an empty feed and a page that is not the feed", () => {
  const url = "https://aplussaigon.com/api/events";
  reads(lists.readAplusSaigon(page("aplus-saigon-events.json"), url), 5, "2026-01-30", "2026-05-16",
    { name: "WADE | A+ GLOBAL", date: "2026-03-15", link: "https://aplussaigon.com/tickets", image: "https://aplussaigon.com/upload/events/4_5-copy3.jpg", startTime: "21:00" });
  assert.deepEqual(lists.readAplusSaigon('{"code":200,"data":{"items":[]}}', url), []);
  assert.equal(lists.readAplusSaigon("<html>", url), null);
});

test("Ciné Saigon: each card's full date and start, a night posted twice read twice, and a card whose name gives another day skipped", () => {
  const url = "https://cinesaigon.vn/event/";
  const html = page("cine-saigon-events.html");
  const nights = lists.readCineSaigon(html, url);
  reads(nights, 4, "2026-11-28", "2026-12-05",
    { name: "AFTER HOURS: JOVYNN | Saturday, 05.12", date: "2026-12-05", link: "https://cinesaigon.vn/event/after-hours-jovynn-saturday-05-12/",
      image: "https://cinesaigon.vn/wp-content/uploads/2026/11/JOVYNN-POSTER-768x960.png", startTime: "21:00" });
  assert.equal(nights.filter((night) => night.name.startsWith("RAVEX")).length, 2);
  assert.equal(lists.readCineSaigon(html.replace("05/12/2026", "06/12/2026"), url).length, 3);
  assert.equal(lists.readCineSaigon("<p>Nothing here</p>", url), null);
});

test("APLUS Hanoi: the act without the date and the club, a year fixed from when the card was posted, and a date that cannot be fixed skipped", () => {
  const url = "https://aplushanoi.com/events-calendar/";
  const nights = lists.readAplusHanoi(page("aplus-hanoi-events.html"), url);
  assert.deepEqual(nights.map(({ name, date }) => `${date} ${name}`), [
    "2026-11-11 JAGER MUSIC x B RAY",
    "2026-11-08 MUSEUM OF SOUND pres. 7 SKIES",
    "2026-08-16 GIUSEPPE OTTAVIANI",
    "2026-06-05 A+GLOBAL #4 pres. FIDELES",
    "2026-05-12 MIKENCO & APLUS HANOI Present: Decade of Glory",
    "2026-05-10 MUSEUM OF SOUND",
    "2026-01-24 ARGY IN VIETNAM | FIRST TIME EVER | THE WORLD-CLASS TECHNO NIGHT",
    "2026-04-03 A+GLOBAL #3: GOOM GUM",
  ]);
  const card = (title, picture = '<img src="https://aplushanoi.com/wp-content/uploads/2026/12/x.jpg">') =>
    `<div class="e-loop-item"><h3 class="t"><a href="https://aplushanoi.com/x/">${title}</a></h3>${picture}</div>`;
  assert.deepEqual(lists.readAplusHanoi(card("A+GLOBAL #6 pres. TUNGEVAAG | SAT 13.02 | APLUS HANOI"), url), [{ name: "A+GLOBAL #6 pres. TUNGEVAAG", date: "2027-02-13", link: "https://aplushanoi.com/x/" }]);
  assert.equal(lists.readAplusHanoi(card("A+GLOBAL #6 pres. TUNGEVAAG | SAT 13.02 | APLUS HANOI", ""), url), null);
  assert.equal(lists.readAplusHanoi(card("A+GLOBAL #6 pres. TUNGEVAAG | SUN 13.02 | APLUS HANOI"), url), null);
  assert.equal(lists.readAplusHanoi("<p>Nothing here</p>", url), null);
});
// ---- end of Vietnam, added 1 Dec 2026 ----

// ---- The Philippines, added 13 Dec 2026 ----
test("HelixPay: every dated night in the shop's data, a ticket's page and picture when one is on sale, a ticket tier dropped; no events and no data", () => {
  const url = "https://octopusmakati.helixpay.ph/";
  const html = page("helixpay-octopus.html");
  const nights = lists.readHelixPay(html, url);
  reads(nights, 3, "2026-01-23", "2026-12-19",
    { name: "ANGEMI", date: "2026-12-19", link: "https://octopusmakati.helixpay.ph/products/pre-sale-tickets-for-angemi",
      image: "https://cdn.helixpay.ph/images/products/43527/140b2fa9_d457_4cb1_964a_57178eaa978d.webp", startTime: "21:00", place: "5043 P. BURGOS ST. POBLACION, MAKATI" });
  assert.equal(nights.find((night) => night.name === "RUDEEJAY").link, url);
  const kimoji = lists.readHelixPay(html.replace('"RUDEEJAY"', '"KIMOJI Live in Nokal (PRESALE)"').replace('"9PM"', '"Doors open at 9pm"'), url);
  assert.deepEqual([kimoji[0].name, kimoji[0].startTime], ["KIMOJI Live in Nokal", "21:00"]);
  assert.deepEqual(lists.readHelixPay('<script>\n merchant: {"events":[]},\n</script>', url), []);
  assert.equal(lists.readHelixPay("<p>Nothing here</p>", url), null);
});
// ---- end of the Philippines, added 13 Dec 2026 ----
