// Readers for clubs that list their nights as plain page text, or in the
// JSON feed their page loads, instead of schema.org Event data. Each knows one layout, so each breaks when
// that site is redesigned; the check then reports it as
// "unreadable" and the other pages still run. Pure: no network, no clock
// (the caller passes the time). event-sources.mjs names which page uses
// which reader.
//
// Every reader takes (html, pageUrl, now) and returns [{ name, date, link?, image?, startTime?, endTime? }]:
// name is the act as the club writes it, date is "YYYY-MM-DD", link,
// when the night has its own page, is that page's https address, and image,
// where the list plainly gives the night's picture, its https address
// (eventImage in parse.mjs; never fetched); startTime and endTime, where
// the list plainly states the night's time, "HH:MM" on the club's clock
// (eventTimes in parse.mjs). A reader of a page that covers many venues (a
// promoter, a listings page) also gives place: the venue as the page names
// it, or the lines that hold it (placeNamed in events.mjs). It returns
// null when it does not recognise the page: for a text list, no night at
// all (the layout has changed); for a feed, an answer that is not the
// feed. A feed that lists no night gives [], which is not a failure.

import { clean, dayOf, decodeEntities, eventImage, eventTimes } from "./parse.mjs";

/**
 * Café del Mar Phuket's events list: each card holds the date three times,
 * first as M/D/YYYY, then as D/M/YYYY twice, then "|", the start time
 * ("10:00 pm") and the stage, then the act in capitals, linked to /events/<slug>.
 *
 * Examples (fixtures/cafe-del-mar-phuket-events.html; events.test.mjs runs it):
 *   → 29 nights from 25 Nov 2026 to 31 May 2027, each with its start, among them
 *     { name: "CARL COX B2B NIC FANCIULLI", date: "2027-01-03", link: "https://phuket.cafedelmar.com/events/carl-cox-jan2027", startTime: "14:00" }
 */
export function readCafeDelMarPhuket(html, pageUrl) {
  const nights = [];
  const card = /dataid-1"[^>]*>(\d{1,2})\/(\d{1,2})\/(\d{4})<\/div>\s*<div[^>]*start-date"[^>]*>(\d{1,2})\/(\d{1,2})\/\d{4}<\/div>([\s\S]*?)<a href="(\/events\/[^"#?]+)"[^>]*>\s*<div class="artist-name">([^<]+)<\/div>/g;
  for (const [, month, day, year, day2, month2, between, path, name] of html.matchAll(card)) {
    // The two spellings of the date must agree, or the layout has changed.
    if (month !== month2 || day !== day2) continue;
    const time = between.match(/>\|<\/div>\s*<div[^>]*>([^<]+)</)?.[1];
    nights.push(night(name, `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`, path, pageUrl, undefined, eventTimes(time)));
  }
  return found(nights);
}

/**
 * CÉ LA VI Singapore's home page highlights: each card holds the date as
 * YYYY-MM-DD, the room ("Club Lounge", "Sky Bar", "Restaurant") and the
 * event's name, linked to /events/<slug>, with its featured picture. Only
 * the Club Lounge counts: the other rooms hold dinners and bar takeovers.
 *
 * Examples (fixtures/ce-la-vi-home.html):
 *   → 3 Club Lounge nights from 28 Nov to 31 Dec 2026, the first
 *     { name: "CÉ LA VI Pres. Fabio Neural", date: "2026-11-28", link: "https://sg.celavi.com/events/ce-la-vi-pres-fabio-neural",
 *       image: "https://cdn.prod.website-files.com/…/6ae85e966bf9155e11c415f7_Fabio%20Neural_28Nov%2726_Web.jpg" }
 */
export function readCeLaVi(html, pageUrl) {
  const nights = [];
  for (const item of html.split(/role="listitem"/).slice(1)) {
    const path = item.match(/href="(\/events\/[^"#?]+)"/)?.[1];
    const date = item.match(/fs-list-field="eventdate"[^>]*>(\d{4}-\d{2}-\d{2})</)?.[1];
    const room = item.match(/eventdate"[^>]*>[^<]*<\/div>\s*<div[^>]*>\s*<div[^>]*>([^<]+)</)?.[1];
    const name = item.match(/<h3[^>]*>([^<]+)<\/h3>/)?.[1];
    const image = eventImage(item.match(/<img\b[^>]*\bsrc="([^"]+)"[^>]*class="eventnew_featuredimg"/)?.[1], pageUrl);
    if (path && date && name && clean(room) === "Club Lounge") nights.push(night(name, date, path, pageUrl, image));
  }
  return found(nights);
}

/**
 * Klymax's "What's On" cards (its site as redesigned by December 2026): the
 * name linked to /events/<slug>, the date as "Friday, 4 December 2026" and
 * the start ("10:00 PM"). The club's own name before the act ("Klymax: …")
 * is dropped, and its daytime sound baths are not nights. It shows the next
 * two weeks or so.
 *
 * Examples (fixtures/klymax-home.html, read 1 Dec 2026):
 *   → [{ name: "Running Hot, Camilo Miranda", date: "2026-12-04", link: "https://klymax.co/events/klymax-running-hot-camilo-miranda", startTime: "22:00" },
 *      { name: "Live at Klymax: OFFSCRIPT", date: "2026-12-11", … }, { name: "Bali 1928: Live Score Cinema", date: "2026-12-13", … }]
 */
export function readKlymax(html, pageUrl) {
  const nights = [];
  for (const [, path, name, rest] of html.matchAll(/<h3 class="card__title[^>]*>\s*<a href="(\/events\/[^"#?]+)"[^>]*>([^<]+)<\/a>([\s\S]*?)<\/article>/g)) {
    const when = rest.match(/>((?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day, \d{1,2} [A-Za-z]+ \d{4})</)?.[1];
    if (!when || /^\s*sound bath/i.test(name)) continue;
    const start = rest.match(/>(\d{1,2}:\d{2} [AP]M)/)?.[1];
    nights.push(night(name.replace(/^\s*Klymax:\s*/i, ""), dayOf(when), path, pageUrl, undefined, start ? eventTimes(start) : {}));
  }
  return found(nights);
}

/**
 * Café del Mar Bali's "What's on": each card gives the date as
 * "31 December 2026" and the event's name; its picture is the <img>
 * whose alt text is that name. Past events follow in the same shape; the
 * check's season leaves them out.
 *
 * Examples (fixtures/cafe-del-mar-bali-whats-on.html):
 *   → 18 nights from 1 May 2023 to 31 Dec 2026, among them
 *     { name: "NEW YEARS EVE 2026", date: "2026-12-31", image: "https://www.cafedelmarbali.co.id/reserve/assets/images/events/event_square_1792567873_6ad86a41d5753.jpg" }
 */
export function readCafeDelMarBali(html, pageUrl) {
  const pictures = new Map();
  for (const [, src, alt] of html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"[^>]*\balt="([^"]+)"/g)) {
    const name = clean(decodeEntities(alt));
    if (name && !pictures.has(name)) pictures.set(name, src);
  }
  const nights = [];
  for (const [, when, name] of html.matchAll(/<span[^>]*>\s*(\d{1,2} [A-Za-z]+ \d{4})\s*<\/span>\s*<h3[^>]*>([^<]+)<\/h3>/g)) {
    nights.push(night(name, dayOf(when), undefined, pageUrl, eventImage(pictures.get(clean(decodeEntities(name)) ?? ""), pageUrl)));
  }
  return found(nights);
}

/**
 * Desa Kitsuné's events: the weekday, then the day and month with no year
 * ("Thu", ",", "26 Nov"), then the event's name. The year is the one, from
 * last month to eleven months ahead, in which that day falls on that
 * weekday; a day that fits no year is skipped.
 *
 * Inputs: now, the check's time, which fixes the year.
 * Examples (fixtures/desa-kitsune-events.html, now 23 Nov 2026):
 *   → [{ name: "FRIENDSGIVING", date: "2026-11-26" }, { name: "INA RÉ 2ND ANNIVERSARY", date: "2026-12-03" },
 *      { name: "ÂME DJ", date: "2026-12-31" }]
 */
export function readDesaKitsune(html, pageUrl, now) {
  const lines = textLines(html);
  const nights = [];
  for (let i = 0; i + 3 < lines.length; i++) {
    const weekday = lines[i].match(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*$/i)?.[1];
    const dayMonth = lines[i + 2].match(/^(\d{1,2}) ([A-Za-z]{3})[a-z]*$/);
    if (!weekday || lines[i + 1] !== "," || !dayMonth) continue;
    const date = yearFor(dayMonth[1], dayMonth[2], weekday, now);
    if (date) nights.push(night(lines[i + 3], date));
  }
  return found(nights);
}

/**
 * Zumana Bali's events for one month, the JSON its events page loads for a
 * month's tab (/api/events?year=2027&month=2): each with a title, its day,
 * a slug and its picture. The page itself holds the next 20 nights only,
 * which hid HUGEL on 3 February (owner, 1 Dec 2026: "our app hasn't found
 * any more events"). The club's own weekly nights ("Zumana Monday") are
 * listed too, as Desa Kitsuné's are. A month with nothing yet is [].
 *
 * Examples (event-lists.test.mjs, the feed's answer on 1 Dec 2026):
 *   February 2027 → [{ name: "HUGEL", date: "2027-02-03", link: "https://zumanabali.com/events/hugel0302",
 *     image: "https://hub.zumanabali.com/storage/454/270203_ZUMANA_PARTY_ANIMALS_HUGEL_WEB-Event-Listing_V1.webp" }]
 *   March 2027 → []
 *   a page that is not the feed → null
 */
export function readZumana(text, pageUrl) {
  return feed(text, "data")?.map((item) => night(item?.title, dayOf(String(item?.date ?? "")), item?.slug && `/events/${encodeURIComponent(item.slug)}`, pageUrl, eventImage(item?.image, pageUrl))).filter(Boolean) ?? null;
}

/**
 * The Full Moon Party's schedule: one row per party, "February 22nd 2027
 * (Mon/Tue)". The party is the act.
 *
 * Examples (fixtures/full-moon-party-schedules.html):
 *   → 16 rows from 24 Nov 2026 to 31 Dec 2027, among them { name: "Full Moon Party", date: "2027-02-22" }
 *     (the two 31 December rows are the New Year party; the season leaves them out)
 */
export function readFullMoonParty(html) {
  const nights = [];
  for (const line of textLines(html)) {
    const row = line.match(/^([A-Z][a-z]+ \d{1,2}(?:st|nd|rd|th) \d{4}) \((?:[A-Z][a-z]{2}\/[A-Z][a-z]{2})\)/);
    if (row) nights.push(night("Full Moon Party", dayOf(row[1])));
  }
  return found(nights);
}

/**
 * Potato Head's events feed, the JSON its "What's on" page loads
 * (/api/cached/experiences?type=Event&categories=music): music events from
 * today to six months ahead, each with a title, its days, a slug, its
 * picture (Image, else Thumbnail), and its start and end times.
 *
 * Examples (fixtures/potato-head-music.json):
 *   → [{ name: "Live at Klymax: OFFSCRIPT", date: "2026-12-11", link: "https://seminyak.potatohead.co/experience/live-at-klymax-offscript",
 *        image: "https://cdn.potatohead.co/139_KLYMAX_OFFSCRIPT_LIVE_AT_KLYMAX_AUG_2026_1920x1080_WEB_4_dd0f32d092.jpg", startTime: "21:00", endTime: "03:00" },
 *      { name: "NYE 2026", date: "2026-12-31", link: "https://seminyak.potatohead.co/experience/new-years-eve",
 *        image: "https://cdn.potatohead.co/New_Year_Eve_NYE_2026_Potato_Head_16x9_65b55abc14.jpg", startTime: "16:00", endTime: "02:00" }]
 */
export function readPotatoHead(text, pageUrl) {
  return feed(text, "data")?.map((item) => {
    const when = item?.Schedule?.[0];
    const date = dayOf(String(when?.dates?.[0] ?? ""));
    // Its first and last day with its clocks, so the next-day rule can check the end.
    const at = (day, clock) => (typeof clock === "string" ? `${dayOf(String(day ?? "")) ?? ""}T${clock}` : undefined);
    const times = eventTimes(at(when?.dates?.[0], when?.startTime), at(when?.dates?.at?.(-1), when?.endTime));
    return night(item?.Title, date, item?.Slug && `/experience/${encodeURIComponent(item.Slug)}`, pageUrl, eventImage(item?.Image?.url ?? item?.Thumbnail?.url, pageUrl), times);
  }).filter(Boolean) ?? null;
}

/**
 * Marquee Singapore's events feed, the WordPress JSON its events page loads
 * (taogroup.com/wp-json/wp/v2/events for venue 824, from a start day on),
 * each with a display title, a start as "11/27/2026 10:00 pm" (month
 * first; its time is the night's start) and its page.
 *
 * Examples (fixtures/marquee-events.json, from 23 Nov 2026; an empty feed is [],
 * and an answer that is not a list is null):
 *   → 11 nights from 27 Nov to 31 Dec 2026, the first
 *     { name: "HOLY PRIEST", date: "2026-11-27", link: "https://taogroup.com/event/27-11-26-holy-priest-marquee-singapore/", startTime: "22:00" }
 */
export function readMarquee(text, pageUrl) {
  return feed(text)?.map((item) => {
    const start = String(item?.acf?.event_start_date ?? "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    const date = start && dayOf(`${start[3]}-${start[1].padStart(2, "0")}-${start[2].padStart(2, "0")}`);
    const link = typeof item?.link === "string" && item.link.startsWith("https://taogroup.com/") ? item.link : undefined;
    return night(item?.acf?.event_title?.display_title, date, link, pageUrl, undefined, eventTimes(item?.acf?.event_start_date));
  }).filter(Boolean) ?? null;
}

/**
 * Savaya's start time for one night, from that night's own page: its Event
 * data gives the day alone ("Jan 30, 2027"), but the page states, under the
 * date, "Doors Open at" and then the time ("3:00 pm"), two text blocks side
 * by side. Only that pair counts: the footer's opening hours ("Saturday:
 * 3:00PM - Close") are the venue's, not the night's, and give nothing. The
 * page names no end.
 *
 * Inputs: html, the night's page as fetched.
 * Output: { startTime } ("HH:MM", eventTimes in parse.mjs), or {} when the
 * page has no such pair or its time cannot be read.
 * Examples (each is a test in event-lists.test.mjs):
 *   readDoorsOpen(<fixtures/savaya-hugel-event.html>) → { startTime: "15:00" }
 *   readDoorsOpen(<fixtures/savaya-event.html>)       → {}   (the trimmed page keeps no such text)
 */
export function readDoorsOpen(html) {
  const time = html.match(/>\s*Doors Open at\s*<\/div>\s*<div[^>]*>\s*([^<]{1,20}?)\s*</i)?.[1];
  return time ? eventTimes(decodeEntities(time)) : {};
}

// ---- Australia ----

/**
 * The Roundhouse's "Comin' Up" cards: the name, linked to its page, then
 * the weekday, day and month with no year ("Fri 05 Feb"), and a picture.
 * The year comes from the weekday, as for Desa Kitsuné. Cards with no date
 * (the weekly free pool) are not shows.
 *
 * Inputs: now, the check's time, which fixes the year.
 * Examples (fixtures/roundhouse-whats-on.html, now 1 Dec 2026; each is a test in event-lists.test.mjs):
 *   → [{ name: "PALEFACE SWISS", date: "2027-02-05", link: "https://www.arc.unsw.edu.au/roundhouse/events/paleface-swiss",
 *        image: "https://www.arc.unsw.edu.au/generated/…jpg?1784978183" }, { name: "DRAMA | 18+", date: "2027-02-06", … }]
 *   a page with no dated card → null
 */
export function readRoundhouse(html, pageUrl, now) {
  const nights = html.split(/<article class="card\b/).slice(1).map((card) => {
    const [, path, name, weekday, day, month] =
      card.match(/<h3 class="card-title[^"]*"><a href="([^"]+)">([^<]+)<\/a><\/h3><p class="card-subtitle"><span>([A-Z][a-z]{2}) (\d{1,2}) ([A-Z][a-z]{2})/) ?? [];
    return day && night(name, yearFor(day, month, weekday, now), path, pageUrl, eventImage(card.match(/<img data-src="([^"]+)"/)?.[1], pageUrl));
  });
  return found(nights);
}

/**
 * PICA's coming events: each card has a picture, the date in a <time>
 * ("Saturday, February 6, 2027") and the name. A card with no date is
 * skipped.
 *
 * Examples (fixtures/pica-events.html; each is a test in event-lists.test.mjs):
 *   → FKJ on 26 Feb and UNDERWORLD: CRAZY CRAZY TOUR on 6 Mar 2027, each with its picture, such as
 *     { name: "FKJ", date: "2027-02-26", image: "https://framerusercontent.com/images/…" }
 *   a page with no dated card → null
 */
export function readPica(html, pageUrl) {
  const nights = html.split('data-framer-name="Artwork"').slice(1).map((card) => {
    const [, when, name] = card.match(/<time\b[^>]*>([^<]+)<\/time>[\s\S]*?<h3\b[^>]*>([^<]+)<\/h3>/) ?? [];
    return when && night(name, dayOf(when), undefined, pageUrl, eventImage(card.match(/<img\b[^>]*?\ssrc="([^"]+)"/)?.[1], pageUrl));
  });
  return found(nights);
}

/**
 * The events of Fuzzy, a Sydney promoter: each poster gives the name, the
 * date ("30 January 2027"), the place ("Gadigal / ivy Sydney [NEW VENUE]"),
 * its page and a picture. Past posters follow the coming ones; the
 * check's season leaves them out.
 *
 * Output: as above; place is each part of the place, as written and
 *   without "Sydney" at its end.
 * Examples (fixtures/fuzzy-events.html; each is a test in event-lists.test.mjs):
 *   → { name: "BENNY BENASSI & FEDDE LE GRANDE", date: "2027-01-30", link: "https://fuzzy.com.au/events/benny_fedde/",
 *       image: "https://fuzzy.com.au/wp-content/…png", place: ["ivy Sydney", "ivy"] }
 *   "Gadigal / ivy Sydney [NEW VENUE]" → place: ["Gadigal", "ivy Sydney", "Gadigal", "ivy"]
 *   a page with no poster → null
 */
export function readFuzzy(html, pageUrl) {
  const nights = html.split('<div class="poster animate').slice(1).map((poster) => {
    const name = poster.match(/class="poster__card-title">([^<]+)</)?.[1];
    const [when = "", where = ""] = [...poster.matchAll(/<span>([^<]*)<\/span>/g)].map(([, text]) => decodeEntities(text));
    const parts = where.replace(/\[.*$/, "").split("/").map((part) => part.trim());
    const link = poster.match(/<a href="([^"]+)"\s+class="poster-link"/)?.[1];
    return at(night(name, dayOf(when), link, pageUrl, eventImage(poster.match(/<img src='([^']+)'/)?.[1], pageUrl)), [...parts, ...parts.map((part) => part.replace(/ Sydney$/, ""))]);
  });
  return found(nights);
}

/**
 * A venue's page on Concerts50, a listings site: one schema.org Event per
 * show, with its own page and its start. A cancelled show is left out. The
 * pictures are of artists, and can show another one of the same name (its
 * Chicane is "la-chicane"), so none is taken. A name split by bars ("Rio |
 * Sebastien Leger") is read from the part that names one of the show's
 * performers, because the act need not come first; with no such part the
 * name stays whole. A venue with nothing listed gives [].
 *
 * Examples (fixtures/concerts50-ivy.html; each is a test in event-lists.test.mjs):
 *   → among them { name: "Return to Rio Presents GUY J", date: "2027-02-21", link: "https://concerts50.com/show/…", startTime: "15:00" }
 *   "Rio | Sebastien Leger", performer "Sébastien Léger" → name: "Sebastien Leger"
 *   the same show with another performer                → name: "Rio | Sebastien Leger"
 *   the same page with that show cancelled → without it
 *   a venue's page with no show            → []
 *   any other page                         → null
 */
export function readConcerts50(html, pageUrl) {
  if (!/<title>[^<|]* Concerts [\d-]+ - [^<|]*\|/.test(html)) return null;
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(([, body]) => {
    let show;
    try {
      show = JSON.parse(body);
    } catch {
      return null;
    }
    if (!/Event$/.test(show?.["@type"]) || /Cancelled$/.test(show.eventStatus)) return null;
    return night(performersPart(show), dayOf(String(show.startDate)), show.url, pageUrl, undefined, eventTimes(show.startDate));
  }).filter(Boolean);
}

// A Concerts50 show's name, or the part of it between bars that names one of its performers, accents aside.
function performersPart(show) {
  const plain = (text) => String(text ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const performers = [show.performer].flat().map((performer) => plain(performer?.name)).filter(Boolean);
  const parts = String(show.name ?? "").split("|");
  if (parts.length < 2) return show.name;
  return parts.find((part) => performers.some((performer) => plain(part).includes(performer))) ?? show.name;
}

/**
 * One tour's page at Untitled Group, the promoter: its title names the act
 * ("Events: Gorgon City — Australia 2027"), and each ticket block is one
 * show: the date ("Fri 5 Mar 2027" or "29.01.2027"), the city and the
 * venue, one to a line. A show whose date cannot be read is skipped.
 *
 * Output: as above; place is the lines of the show's block.
 * Examples (fixtures/untitled-gorgon-city.html; each is a test in event-lists.test.mjs):
 *   → 3 shows named "Gorgon City — Australia 2027": 5 Mar (place holds "The Timber Yard"), 6 Mar and 7 Mar
 *   a block with "29.01.2027" → date: "2027-01-29"
 *   any other page            → null
 */
export function readUntitled(html, pageUrl) {
  if (!html.includes('class="ticket_block')) return null;
  const name = html.match(/<title>\s*(?:Events:\s*)?([^<]+)/)?.[1];
  const image = eventImage(html.match(/<img src="([^"]+)"[^>]*class="mobile_image_show/)?.[1], pageUrl);
  return [...html.matchAll(/<div class="ticket_block"><div class="rich_text w-richtext">([\s\S]*?)<\/div>/g)]
    .map(([, block]) => {
      const place = textLines(block);
      const date = place.map((line) => dayOf(line.replace(/^(\d{2})\.(\d{2})\.(\d{4})$/, "$3-$2-$1"))).find(Boolean);
      return at(night(name, date, undefined, pageUrl, image), place);
    })
    .filter(Boolean);
}

/**
 * One month of a city's club nights at Techno Airlines, a listings site:
 * each row gives the day, the show's name and page there, the venue and
 * the start ("Port Beach Brewery · 16:00"). The month is in the page's
 * address. The pictures are the site's own, so none is taken.
 *
 * Inputs: pageUrl ends in the month, "…/perth/2027-03".
 * Output: as above; place is the venue. A month with nothing listed gives [].
 * Examples (fixtures/techno-airlines-perth.html; each is a test in event-lists.test.mjs):
 *   → 3 shows, the last { name: "Glitterbox Perth 2027", date: "2027-03-14", link: "https://www.technoairlines.com/event/…",
 *     startTime: "16:00", place: "Port Beach Brewery" }
 *   a month with no rows, whose title has no count   → []
 *   a title that counts 3 shows, but no row can be read → null   (the layout has changed)
 */
export function readTechnoAirlines(html, pageUrl) {
  const month = pageUrl.match(/\/(\d{4}-\d{2})$/)?.[1];
  const title = html.match(/<title>(Techno Events in [^<]*)/)?.[1];
  if (!month || !title) return null;
  const nights = [...html.matchAll(/<li class="tev-row[^"]*"><span class="tev-d"><b>(\d{1,2})<\/b>([\s\S]*?)<\/li>/g)].map(([, day, rest]) => {
    const [, link, name, where = ""] = rest.match(/class="tev-tt" href="([^"]+)">([^<]+)<\/a>(?:<small>([^<]*)<)?/) ?? [];
    const [place, start] = decodeEntities(where).split(" · ");
    return at(night(name, dayOf(`${month}-${day.padStart(2, "0")}`), link, pageUrl, undefined, eventTimes(start)), place);
  });
  return found(nights) ?? (/\(\d+\)/.test(title) ? null : []);
}

/**
 * The feed of The Events Calendar, a WordPress add-on
 * (/wp-json/tribe/events/v1/events): OASIS's own events, and the gig guide
 * of X-Press, a Perth magazine.
 *
 * Output: as above; place is the event's venue. A feed with nothing in it gives [].
 * Examples (fixtures/oasis-events.json; each is a test in event-lists.test.mjs):
 *   → among them { name: "Oasis presents NICK WARREN (UK) – Friday Night 12th February 2027", date: "2027-02-12",
 *     link: "https://oasiscruising.com.au/event/…", image: "https://oasiscruising.com.au/…avif", startTime: "19:00", endTime: "23:30", place: "Oasis" }
 *   '{"events":[]}' → []
 *   "<html>"        → null
 */
export function readEventsCalendar(text, pageUrl) {
  return feed(text, "events")?.map((item) =>
    at(
      night(item?.title, dayOf(String(item?.start_date ?? "")), item?.url, pageUrl, eventImage(item?.image?.url, pageUrl), eventTimes(item?.start_date, item?.end_date)),
      decodeEntities(String(item?.venue?.venue ?? "")),
    ),
  ).filter(Boolean) ?? null;
}

/**
 * Riviera Beach Club's events page: each card gives the name, then the
 * date ("February 14, 2027"). Past events are pictures, not cards.
 *
 * Examples (fixtures/riviera-events.html; each is a test in event-lists.test.mjs):
 *   → [{ name: "JOSH BAKER", date: "2027-02-14" }, { name: "SKY DISCO", date: "2027-03-07" }]
 *   a page with no card → null
 */
export function readRiviera(html) {
  const card = /<h4 class="elementor-heading-title[^"]*">([^<]+)<\/h4>(?:(?!<h4)[\s\S])*?<p class="elementor-heading-title[^"]*">([^<]+)<\/p>/g;
  return found([...html.matchAll(card)].map(([, name, when]) => night(name, dayOf(when))));
}

// A night at the venue its page names; null stays null.
function at(found, place) {
  return found && { ...found, place };
}

// ---- Asia, added 1 Dec 2026 ----

/**
 * Baligasm's page for one month of Bali events ("/events/february-2027"):
 * each card links to /event/<slug> and gives the name, the club, the month
 * and day ("FEB", "14"), and the weekday and hour ("Sun · 1 PM"). The year
 * comes from the page's address. Its pictures are not taken.
 *
 * Output: as above; place is the club. A month with nothing yet gives [].
 * Examples (fixtures/baligasm-january-2027.html; each is a test in event-lists.test.mjs):
 *   → among them { name: "JUNO", date: "2027-01-26", link: "https://baligasm.com/event/desa-kitsune-juno-jan-2027", startTime: "20:00", place: "Desa Kitsuné" }
 *   "Nothing is listed for March 2027 yet." → []
 *   any other page                          → null
 */
export function readBaligasm(html, pageUrl) {
  const year = new URL(pageUrl).pathname.match(/-(\d{4})$/)?.[1];
  const nights = [...html.matchAll(/<a\b[^>]*\bhref="(\/event\/[^"#?]+)"[^>]*>\s*<article\b([\s\S]*?)<\/article>/g)].map(([, path, card]) => {
    const [, month, day] = card.match(/<span[^>]*>([A-Z]{3})<\/span>\s*<span[^>]*>(\d{1,2})<\/span>/) ?? [];
    const [, hour, minutes = ":00", half] = card.replace(/<!--.*?-->/g, "").match(/>[A-Z][a-z]{2}\s*·\s*(\d{1,2})(:\d{2})? ([AP]M)</) ?? [];
    const name = card.match(/<h3[^>]*>([^<]+)</)?.[1];
    const club = words(card.match(/<span class="font-medium truncate">([^<]*)</)?.[1]);
    return at(night(name, dayOf(`${day} ${month} ${year}`), path, pageUrl, undefined, hour ? eventTimes(`${hour}${minutes} ${half}`) : {}), club);
  });
  return found(nights) ?? (/>Nothing is listed for /.test(html) ? [] : null);
}

/**
 * Phuket.net's events: each has a title, a link, its first day
 * ("16-12-2026"), its hours and its place. All of them are in the page;
 * "Load more" only shows them. Its nightlife page leaves out XANA's. Its
 * pictures are not taken.
 *
 * Output: as above; place is the event's place and what its title names,
 *   because a Yona night's place can be the pier its boat leaves from.
 * Examples (fixtures/phuket-net-events.html; each is a test in event-lists.test.mjs):
 *   → [{ name: "Afrodise at Yona Beach Club", date: "2026-12-12", …, place: ["Patong Boat Pier, Patong", "Afrodise", "Yona Beach Club"] },
 *      { name: "Carly Wilford at Armania Phuket", date: "2026-12-16", …, startTime: "22:00", endTime: "04:00", … }]
 *   any other page → null
 */
export function readPhuketNet(html, pageUrl) {
  return found(html.split(/<li>\s*<div id="post-/).slice(1).map((item) => {
    const [, link, title] = item.match(/class="tribe-event-url" href="([^"]+)" title='([^']*)'/) ?? [];
    const [, day, month, year] = item.match(/class="start-date"[^>]*>\s*(\d{2})-(\d{2})-(\d{4})/) ?? [];
    const place = words(item.match(/VENUE : <\/span>([^<]*)/)?.[1]);
    const [from, to] = words(item.match(/TIME : <\/span>([^<]*)/)?.[1]).split(" - ");
    return at(night(title, dayOf(`${year}-${month}-${day}`), link, pageUrl, undefined, eventTimes(from, to)), [place, ...pieces(title)]);
  }));
}

/**
 * The events page of Retox Sessions, a Bangkok promoter at Sphere Hall,
 * ONYX, Baccarat and Mustache: each event has a title, the day and the place.
 *
 * Output: as above; place is the event's place.
 * Examples (fixtures/retox-sessions-events.html; each is a test in event-lists.test.mjs):
 *   → among them { name: "Retox Sessions presents Baby J at Sphere Hall", date: "2026-05-27",
 *     link: "https://retoxsessions.com/events/…", place: "Sphere Hall (5th Floor Emsphere)" }
 *   any other page → null
 */
export function readRetoxSessions(html, pageUrl) {
  const post = /events-post_title">\s*<a href="([^"]+)">([^<]+)<\/a>(?:(?!events-post_title)[\s\S])*?class="post_date">([^<]+)<(?:(?!events-post_title)[\s\S])*?class='post_location'>\s*<span>([^<]*)</g;
  return found([...html.matchAll(post)].map(([, link, title, day, place]) => at(night(title, dayOf(day), link, pageUrl), words(place))));
}

/**
 * Mixmag Asia's event posts for Thailand: "Bangkok: Bar Temp. presents
 * Lazberry", then the day. A post whose second line is not one day, such
 * as a feature or three days in a row, is skipped.
 *
 * Output: as above, the name without its city; place is what the title names.
 * Examples (fixtures/mixmag-asia-thailand.html; each is a test in event-lists.test.mjs):
 *   → [{ name: "Bar Temp. presents Lazberry", date: "2026-08-02", link: "https://mixmag.asia/read/…", place: ["Bar Temp.", "Lazberry"] }]
 *     (not "Salon Kiku 2nd Anniversary", "September 17, 18 & 19, 2026")
 *   any other page → null
 */
export function readMixmagAsia(html, pageUrl) {
  const posts = [...html.matchAll(/<a href="(\/read\/[^"]+)" class="story-block__clickable">[\s\S]*?story-block__title">([\s\S]*?)<\/h3>[\s\S]*?story-block__excerpt">([\s\S]*?)<\/div>/g)];
  return found(posts.map(([, path, title, when]) => {
    const name = words(title).replace(/^[A-Z][a-z]+: /, "");
    return at(night(name, /^[A-Z][a-z]+day, /.test(words(when)) ? dayOf(words(when)) : null, path, pageUrl), pieces(name));
  }));
}

/**
 * One night's page at Barfunk, the group that runs Armania: its heading
 * names the act, and the day is under "Event details" ("18. December 2026").
 * Its events page takes 7 to 14 seconds, so the check opens the nights the
 * site's feed lists instead (a source's feed and showsOn).
 *
 * Examples (fixtures/barfunk-david-penn.html; each is a test in event-lists.test.mjs):
 *   → [{ name: "DAVID PENN at Armania Phuket", date: "2026-12-18" }]
 *   a page with no such day → null
 */
export function readBarfunkNight(html) {
  const name = html.match(/<h1 class="c-post__title[^"]*">([^<]+)</)?.[1];
  const [, day, month] = html.match(/class="c-post__meta">\s*(\d{1,2})\. ([A-Z][a-z]+ \d{4})/) ?? [];
  return found([night(name, dayOf(`${day} ${month}`))]);
}

/**
 * Zamna's page for its Phuket festival: a heading, then its facts, "Date"
 * ("Jan 29, 2027"), "Time" and "Venue". A festival of two days is listed
 * on its first.
 *
 * Output: as above; place is the venue.
 * Examples (fixtures/zamna-phuket.html; each is a test in event-lists.test.mjs):
 *   → [{ name: "Zamna Phuket", date: "2027-01-29", startTime: "16:00", place: "Yeden Gardens" }]
 *   a page with no date → null
 */
export function readZamna(html) {
  const fact = (label) => words(html.match(new RegExp(`<dt>${label}</dt>\\s*<dd>([^<]+)<`))?.[1]);
  const name = html.match(/<h1\b[^>]*>([^<]+)</)?.[1];
  return found([at(night(name, dayOf(fact("Date")), undefined, undefined, undefined, eventTimes(fact("Time"))), fact("Venue"))]);
}

/**
 * Zouk's own cards, one per night, each linked to
 * /<room>/event/EVE…<YYYYMMDD>/<slug>/ with its name and flyer. Its Event
 * data holds only the next ten nights and no time; the cards go on to the
 * end of what is announced (37 nights on 1 Dec 2026, KASKADE among them).
 *
 * Examples (fixtures/zouk-cards.html; each is a test in event-lists.test.mjs):
 *   → among them { name: "KASKADE", date: "2026-12-18", link: "https://zoukgroup.com/singapore/zouk/event/EVE109748600020261218/kaskade/", image: "https://venueeventartist.com/…png" }
 *   a card whose address ends in no real day → skipped
 *   any other page                           → null
 */
export function readZouk(html, pageUrl) {
  return found([...html.matchAll(/<a href="([^"]*\/event\/EVE\d+\/[^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map(([, link, card]) => {
    const [, year, month, day] = link.match(/(\d{4})(\d{2})(\d{2})\/[^/]*\/?$/) ?? [];
    const name = card.match(/class="uwsname">\s*<span>([^<]+)</)?.[1];
    return night(name, dayOf(`${year}-${month}-${day}`), link, pageUrl, eventImage(card.match(/<img\b[^>]*\bsrc="([^"]+)"/)?.[1], pageUrl));
  }));
}

/**
 * The Half Moon Festival's own dates page: each coming party has a title
 * with its one or two days ("16th DEC:Harmony beach (3pm till midnight) //
 * 17th DEC: Halfmoon magic forest …"), and is listed on its first. It
 * writes no year; the year is the one that puts the day in the next 11
 * months. Only the next parties are listed (two on 1 Dec 2026).
 *
 * Inputs: now, in milliseconds, for the year.
 * Examples (fixtures/half-moon-dates.html, read on 1 Dec 2026; each is a test in event-lists.test.mjs):
 *   → "Half Moon Festival" on 2026-12-02 and 2026-12-16 (not on the 3rd or the 17th)
 *   "13th FEB:Harmony beach" → 2027-02-13
 *   any other page → null
 */
export function readHalfMoon(html, pageUrl, now) {
  const titles = new Set(textLines(html).map((line) => line.match(/^(\d{1,2})(?:st|nd|rd|th) ([A-Za-z]{3,9}):/)?.slice(1).join(" ")).filter(Boolean));
  return found([...titles].map((title) => {
    const from = new Date(now - 31 * 86_400_000).toISOString().slice(0, 10);
    const days = [0, 1].map((more) => dayOf(`${title} ${new Date(now).getUTCFullYear() + more}`));
    return night("Half Moon Festival", days.find((day) => day && day >= from));
  }));
}

/**
 * Koh Samui Travel Hub's calendar, which covers Koh Phangan's parties too:
 * each entry has a title, a place and its dates ("26 February 2027 to 28
 * February 2027"; the first day counts). An entry with no day is skipped.
 *
 * Output: as above; place is what the entry's place and title name.
 * Examples (fixtures/samui-travel-hub-events.html; each is a test in event-lists.test.mjs):
 *   → [{ name: "Jungle Experience Koh Phangan", date: "2026-11-23", …, place: ["Jungle Experience Venue, Baan Tai, Koh Phangan", …] },
 *      { name: "Awakenest Festival", date: "2027-02-26", link: "https://www.kohsamuitravelhub.com/events/awakenest-festival/",
 *        place: ["Awakenest", "Stayfly, Koh Phangan, Surat Thani", "Awakenest Festival"] }]
 *     (not the one dated "TBA")
 *   any other page → null
 */
export function readSamuiTravelHub(html, pageUrl) {
  const entry = /class="entry-title[^"]*">\s*<a href="([^"]+)">([^<]+)<\/a><\/h2>\s*<span class="hp-category-location">([\s\S]*?)<\/span><br>\s*<strong>([^<]*)</g;
  return found([...html.matchAll(entry)].map(([, link, title, place, when]) => at(night(title, dayOf(when), link, pageUrl), [...pieces(place), ...pieces(title)])));
}

/**
 * Waterfall Party's events feed, the JSON its events page loads. The act
 * follows "Waterfall Festival –"; a night with only its date there keeps
 * "Waterfall Festival". The feed's clock is UTC, so the day is read seven
 * hours on, and no time is given.
 *
 * Examples (fixtures/waterfall-events.json; each is a test in event-lists.test.mjs):
 *   → among them { name: "Noel Holler & VIMA", date: "2026-12-09", link: "https://waterfallpartykohphangan.com/events/…",
 *     image: "https://api.waterfallpartykohphangan.com/…" } and { name: "Waterfall Festival", date: "2027-01-20", … }
 *   "2027-02-10T18:00:00.000Z" (1 am on the 11th on the island) → "2027-02-11"
 *   "[]"     → []
 *   "<html>" → null
 */
export function readWaterfall(text, pageUrl) {
  return feed(text)?.filter((item) => item?.status === "PUBLISHED").map((item) => {
    const start = Date.parse(item.date);
    const act = words(item.title).replace(/^Waterfall Festival\s*[–-]\s*/, "");
    const name = /^[A-Z][a-z]+ \d{1,2}(?:, \d{4})?$/.test(act) ? "Waterfall Festival" : act;
    const link = item.slug && `https://waterfallpartykohphangan.com/events/${encodeURIComponent(item.slug)}`;
    return night(name, start ? new Date(start + 7 * 3_600_000).toISOString().slice(0, 10) : null, link, pageUrl, eventImage(item.heroImageUrl, pageUrl));
  }).filter(Boolean) ?? null;
}

/**
 * Goabase's list of psytrance parties in Thailand, a public JSON feed it
 * offers for reuse with a link back, which each show's link is. A name
 * often carries its place ("Sola Luna at Waterfall"). The hours are the
 * party's own clock (Goabase writes a German offset). Its pictures are not taken.
 *
 * Output: as above; place is what the name holds. A feed with no party gives [].
 * Examples (fixtures/goabase-thailand.json; each is a test in event-lists.test.mjs):
 *   → among them { name: "Sola Luna at Waterfall", date: "2027-01-06", link: "https://www.goabase.net/party/sola-luna-at-waterfall/118718",
 *     startTime: "21:00", endTime: "13:00", place: ["Sola Luna", "Waterfall"] }
 *   '{"partylist":[]}' → []
 *   "<html>"           → null
 */
export function readGoabase(text, pageUrl) {
  return feed(text, "partylist")?.map((item) =>
    at(
      night(item?.nameParty, dayOf(String(item?.dateStart ?? "")), item?.urlPartyHtml, pageUrl, undefined, eventTimes(item?.dateStart, item?.dateEnd)),
      pieces(item?.nameParty),
    ),
  ).filter(Boolean) ?? null;
}

// The words of a piece of a page or a feed, without its tags; "" for none.
function words(html) {
  return clean(decodeEntities(String(html ?? "")).replace(/<[^>]+>/g, "")) ?? "";
}

// The parts of a name or a place, any of which may be the venue: "Afrodise at Yona Beach Club" gives "Afrodise" and
// "Yona Beach Club".
function pieces(text) {
  return words(text).split(/\s+(?:at|@|presents|[-–|])\s+/i).filter(Boolean);
}
// ---- end of Asia, added 1 Dec 2026 ----

// ---- Vietnam, added 1 Dec 2026 ----

/**
 * APLUS Saigon's events feed, the JSON its tickets page loads
 * (/api/events): every night the club has held or sells, newest first, each
 * with a name ("WADE | A+ GLOBAL"), a start ("2026-03-15 21:00:00", the
 * club's clock), an end or null, and a picture. No night has a page of its
 * own, so each links to the tickets page. Every item says status "DRAFT",
 * past ones too, so the field says nothing and is not read.
 *
 * Examples (fixtures/aplus-saigon-events.json, cut from the feed of 1 Dec 2026; each is a test in event-lists.test.mjs):
 *   → 5 nights, among them { name: "WADE | A+ GLOBAL", date: "2026-03-15", link: "https://aplussaigon.com/tickets",
 *     image: "https://aplussaigon.com/upload/events/4_5-copy3.jpg", startTime: "21:00" }
 *     and { name: "SOEL | A+ GLOBAL", date: "2026-04-18", …, startTime: "20:30", endTime: "00:30" }
 *   '{"code":200,"data":{"items":[]}}' → []
 *   "<html>"                            → null   (the feed is down and the server answers with a page)
 */
export function readAplusSaigon(text, pageUrl) {
  return feed(text, "data.items")?.map((item) =>
    night(item?.name, dayOf(String(item?.startTime ?? "")), "/tickets", pageUrl, eventImage(item?.imageUrl, pageUrl), eventTimes(item?.startTime, item?.endTime ?? undefined)),
  ).filter(Boolean) ?? null;
}

/**
 * Ciné Saigon's events page (/event/): one card per night, newest post
 * first, each with its name and day ("ROADTRIP TO CINÉ #20: BASSJACKERS |
 * Friday, 20.11"), its full date and start ("20/11/2026 9:00 pm", day
 * first), its page and its poster. The coming nights also sit in a slider
 * at the top, so a night can be read twice; the check keeps it once. A card
 * whose name gives another day than its date is skipped: the date cannot be
 * trusted.
 *
 * Examples (fixtures/cine-saigon-events.html, cut from the page of 1 Dec 2026; each is a test in event-lists.test.mjs):
 *   → 4 cards, among them { name: "AFTER HOURS: JOVYNN | Saturday, 05.12", date: "2026-12-05",
 *     link: "https://cinesaigon.vn/event/after-hours-jovynn-saturday-05-12/", image: "https://cinesaigon.vn/…JOVYNN-POSTER-768x960.png",
 *     startTime: "21:00" }, and RAVEX on 28 Nov twice, posted under two addresses
 *   the JOVYNN card dated 06/12/2026 → skipped
 *   a page with no card → null
 */
export function readCineSaigon(html, pageUrl) {
  return found(html.split(/<div class="archive-event_item">/).slice(1).map((card) => {
    const name = card.match(/class="archive-event_item_title">([^<]+)</)?.[1];
    const when = card.match(/class="archive-event_item_date">(?:<i\b[^>]*><\/i>)?\s*(\d{1,2})\/(\d{1,2})\/(\d{4})([^<]*)</);
    const link = card.match(/<a class="btn-buy" href="(https:\/\/cinesaigon\.vn\/event\/[^"#?]+)"/)?.[1];
    if (!name || !when) return null;
    const [, day, month, year, clock] = when;
    const named = decodeEntities(name).match(/(\d{1,2})\.(\d{1,2})\s*$/);
    if (named && (Number(named[1]) !== Number(day) || Number(named[2]) !== Number(month))) return null;
    const date = dayOf(`${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`);
    const image = eventImage(card.match(/<img src="([^"]+)"/)?.[1], pageUrl);
    return night(name, date, link, pageUrl, image, eventTimes(clock));
  }));
}

/**
 * APLUS Hanoi's events calendar (/events-calendar/): one card per ticketed
 * headline night, linked to its ticket page, named in one of several ways:
 * "MUSEUM OF SOUND pres. 7 SKIES | APLUS HANOI | 08.11", "A+GLOBAL #4 pres.
 * FIDELES | FRI 05 JUNE | APLUS HANOI x DJ MAG", "MUSEUM OF SOUND | SUNDAY
 * 16.08.2026 | SPECIAL GUEST: GIUSEPPE OTTAVIANI (DJ MAG TOP 89)". The name
 * is what is left without the date, the weekday and the club ("APLUS HANOI",
 * "APLUS HANOI x DJ MAG", "APLUS HANOI present"); a special guest, when
 * named, is the act. A date with no year takes the year that puts it
 * between a month before and eleven months after the card was posted, which
 * its picture's address gives (/wp-content/uploads/2026/10/): the list goes
 * back years, so today cannot decide. A named weekday must fall on that
 * date. A card is skipped when its date cannot be fixed that way: no date,
 * no year and no picture, or the wrong weekday. Six cards a page; its
 * resident nights are not here. Its pictures are not taken.
 *
 * Examples (fixtures/aplus-hanoi-events.html, cut from the page and its second page on 1 Dec 2026; each is a test in
 * event-lists.test.mjs):
 *   → 8 nights, among them { name: "JAGER MUSIC x B RAY", date: "2026-11-11", link: "https://aplushanoi.com/jager-music-x-b-ray-11-11-aplus-hanoi/" },
 *     { name: "GIUSEPPE OTTAVIANI", date: "2026-08-16", … }, { name: "A+GLOBAL #3: GOOM GUM", date: "2026-04-03", … }
 *     and ARGY on 2026-01-24; not "Museum of Sound presents CRISTOPH | SUNDAY, 02.10", posted in October 2025,
 *     since 2 October 2025 is a Thursday
 *   "… | SAT 13.02 | APLUS HANOI", posted 2026/12      → 2027-02-13
 *   the same with no picture, or posted 2026/12 as "SUN 13.02" → skipped
 *   a page with no card → null
 */
export function readAplusHanoi(html, pageUrl) {
  const cards = html.split(/<div\b[^>]*\bclass="[^"]*\be-loop-item\b/).slice(1);
  return found(cards.map((card) => {
    const [, link, title] = card.match(/<h3\b[^>]*><a href="([^"]+)">([^<]+)<\/a><\/h3>/) ?? [];
    if (!title) return null;
    const parts = decodeEntities(title).split(/\s*\|\s*|\s+[–—-]\s+/).map((part) => part.trim()).filter(Boolean);
    const [, year, month] = card.match(/\/wp-content\/uploads\/(\d{4})\/(\d{2})\//) ?? [];
    const posted = year ? Date.UTC(Number(year), Number(month) - 1, 1) : undefined;
    const date = hanoiDate(parts.join(" "), posted);
    const kept = parts.filter((part) => !DATE_ONLY.test(part) && !/^aplus hanoi(?: x .*)?$/i.test(part)).map((part) => part.replace(/^aplus hanoi presents?:?\s+/i, ""));
    const guest = kept.map((part) => part.match(/^special guests?:\s*(.+?)(?:\s*\([^)]*\))?$/i)?.[1]).find(Boolean);
    return night(guest ?? kept.join(" | "), date, link, pageUrl);
  }));
}

// A part of an APLUS Hanoi name that holds only a weekday, a date, or both.
const WEEKDAY = "(?:mon|tue|tues|wed|wednes|thu|thur|thurs|fri|sat|satur|sun)(?:day)?";
const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*";
const DATE_ONLY = new RegExp(`^(?:${WEEKDAY}|\\d{1,2}\\.\\d{1,2}(?:\\.\\d{2,4})?|\\d{1,2} ${MONTH}|tonight|[\\s,])+$`, "i");

// The day an APLUS Hanoi name gives, "YYYY-MM-DD", or null: "16.08.2026", "12.05.26", or "08.11" and "05 JUNE" in the
// year after the card was posted (posted, in ms; none gives null), checked against its weekday when it names one.
function hanoiDate(name, posted) {
  const weekday = name.match(new RegExp(`\\b(${WEEKDAY})\\b`, "i"))?.[1];
  const full = name.match(/\b(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})\b/);
  const dayMonth = name.match(/\b(\d{1,2})\.(\d{1,2})\b/);
  const named = name.match(new RegExp(`\\b(\\d{1,2}) (${MONTH})\\b`, "i"));
  if (full) {
    const year = full[3].length === 2 ? `20${full[3]}` : full[3];
    const date = dayOf(`${year}-${full[2].padStart(2, "0")}-${full[1].padStart(2, "0")}`);
    return date && (!weekday || WEEKDAYS[new Date(date).getUTCDay()] === weekday.slice(0, 3).toLowerCase()) ? date : null;
  }
  if (posted === undefined) return null;
  if (dayMonth) return yearFor(dayMonth[1], Number(dayMonth[2]), weekday, posted);
  if (named) return yearFor(named[1], named[2], weekday, posted);
  return null;
}
// ---- end of Vietnam, added 1 Dec 2026 ----

// ---- The Philippines, added 13 Dec 2026 ----

/**
 * A HelixPay ticket shop (https://<club>.helixpay.ph/, or the club's own
 * domain on HelixPay), where Manila's clubs and promoters sell their nights.
 * The page draws itself by script, but it carries the shop's data in
 * `window.HELIXPAY = Object.freeze({ … })`: one line `merchant: {…},` whose
 * `events` hold every night the shop has sold, past ones too, each with a
 * name, a location, a date and a start ("9PM", "10:00PM", "Doors open at
 * 9pm"), and one line `initialProducts: […],` with the tickets on sale. A
 * night with a ticket on sale links to that ticket's page and has its
 * picture; any other links to the shop. A night with no date (the club's
 * weekday entry tickets) is not a night. A ticket tier at the end of a name,
 * "(PRESALE)" or "(EARLY BIRD TICKETS)", is dropped, so its tiers read as one
 * night. place is the event's location, for a promoter whose nights move.
 *
 * Examples (fixtures/helixpay-octopus.html, cut from Octopus Makati's shop on 13 Dec 2026; each is a test in
 * event-lists.test.mjs):
 *   → 3 nights, among them { name: "ANGEMI", date: "2026-12-19", link: "https://octopusmakati.helixpay.ph/products/pre-sale-tickets-for-angemi",
 *     image: "https://cdn.helixpay.ph/images/products/43527/…webp", startTime: "21:00", place: "5043 P. BURGOS ST. POBLACION, MAKATI" }
 *     and { name: "RUDEEJAY", date: "2026-01-23", link: "https://octopusmakati.helixpay.ph/", startTime: "21:00", … }
 *   "KIMOJI Live in Nokal (PRESALE)", start "Doors open at 9pm" → { name: "KIMOJI Live in Nokal", startTime: "21:00", … }
 *   a shop with no events, merchant: {"events":[]}       → []
 *   a page without the shop's data                       → null   (HelixPay has changed its page)
 */
export function readHelixPay(html, pageUrl) {
  const merchant = scriptValue(html, "merchant");
  const events = merchant?.events;
  if (!Array.isArray(events)) return null;
  const products = scriptValue(html, "initialProducts");
  const ticketOf = (event) => (Array.isArray(products) ? products : []).find((product) => product?.event_id === event?.id && typeof product.slug === "string");
  return events.map((event) => {
    const ticket = ticketOf(event);
    const name = String(event?.name ?? "").replace(/\s*\([^)]*\b(?:pre-?sale|tickets?|early bird)\b[^)]*\)\s*$/i, "");
    const path = ticket ? `/products/${encodeURIComponent(ticket.slug)}` : "/";
    return at(night(name, dayOf(String(event?.date ?? "")), path, pageUrl, eventImage(ticket?.images?.[0]?.image_path, pageUrl), eventTimes(clockWithMinutes(event?.start_time))), decodeEntities(String(event?.location ?? "")));
  }).filter(Boolean);
}

// One `key: value,` line of the shop's script data, parsed as JSON; undefined when the line is missing or broken.
function scriptValue(html, key) {
  const line = html.match(new RegExp(`^\\s*${key}:\\s*([[{].*[\\]}]),\\s*$`, "m"))?.[1];
  try {
    return line === undefined ? undefined : JSON.parse(line);
  } catch {
    return undefined;
  }
}

// "9PM" as "9:00 PM", so the shared clock reads an hour written without its minutes; any other text is unchanged.
function clockWithMinutes(text) {
  return typeof text === "string" ? text.replace(/(?<![:\d])(\d{1,2})\s*([ap])\.?m\b/i, "$1:00 $2m") : text;
}
// ---- end of the Philippines, added 13 Dec 2026 ----

// ---- Shared by the readers ----

// The list in a JSON answer (at key, when given; "data.items" goes two deep), or null for anything else.
function feed(text, key) {
  try {
    const value = JSON.parse(text);
    const list = key ? key.split(".").reduce((inner, step) => inner?.[step], value) : value;
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}

// The nights a text list gave, or null when it gave none.
function found(nights) {
  const real = nights.filter(Boolean);
  return real.length ? real : null;
}

// One night, or null when the name or the date is missing; its picture and times only when there are some.
function night(name, date, path, pageUrl, image, times = {}) {
  const text = clean(decodeEntities(name ?? ""));
  if (!text || !date) return null;
  const pic = { ...(image ? { image } : {}), ...times };
  if (!path) return { name: text, date, ...pic };
  const link = new URL(path, pageUrl);
  link.protocol = "https:";
  return { name: text, date, link: link.toString(), ...pic };
}

// The page's visible text, one line per block, without scripts and styles.
function textLines(html) {
  return decodeEntities(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, "\n"))
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// "YYYY-MM-DD" for a day and month with no year (month as a name, or a number from 1), between a month ago and eleven
// months ahead. When a weekday is given, the date must fall on it; null when no year fits.
function yearFor(day, month, weekday, now) {
  const m = typeof month === "number" ? month - 1 : MONTHS.indexOf(month.slice(0, 3).toLowerCase());
  const w = weekday ? WEEKDAYS.indexOf(weekday.slice(0, 3).toLowerCase()) : -1;
  const from = now - 31 * 86_400_000;
  const to = now + 335 * 86_400_000;
  for (const year of [new Date(now).getUTCFullYear(), new Date(now).getUTCFullYear() + 1]) {
    const at = Date.UTC(year, m, Number(day));
    const date = new Date(at);
    if (m >= 0 && date.getUTCDate() === Number(day) && (!weekday || date.getUTCDay() === w) && at >= from && at <= to) return date.toISOString().slice(0, 10);
  }
  return null;
}
