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

test("Moshtix: a venue's shows on sale, not the workshop or a cancelled show; none on sale is []", () => {
  const url = "https://www.moshtix.com.au/v2/venues/roundhouse-sydney/756";
  const html = page("moshtix-roundhouse.html");
  const shows = lists.readMoshtix(html, url);
  assert.deepEqual(shows.map((show) => `${show.date} ${show.name}`), ["2027-02-06 DRAMA", "2027-02-19 Josh Baker []"]);
  const { link, image, ...rest } = shows[0];
  assert.match(link, /^https:\/\/www\.moshtix\.com\.au\/v2\/event\/drama\/\d+$/);
  assert.match(image, /^https:\/\/www\.moshtix\.com\.au\/uploads\/.+x600x600$/);
  assert.deepEqual(rest, { name: "DRAMA", date: "2027-02-06", startTime: "19:00", endTime: "23:00" });
  assert.deepEqual(lists.readMoshtix(html.replace("EventScheduled", "EventCancelled"), url).map((show) => show.name), ["Josh Baker []"]);
  assert.deepEqual(lists.readMoshtix("<title>What's on at Summa House | Moshtix</title>", url), []);
  assert.equal(lists.readMoshtix("<title>Page not found</title>", url), null);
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
