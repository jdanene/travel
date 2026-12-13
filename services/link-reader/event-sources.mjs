// The pages the events check reads, so the group hears who is playing at
// the trip's clubs wherever it is announced (README.md, "What it is for").
// This file is the only place that names them, and their hosts are the
// only hosts the check opens. It does not fetch anything.
//
// A source names the club as the trip's lists name it (data/places.json),
// its destination and area, the page that lists its events, and, when the
// events sit one to a page, the shape of a link to such a page. A club whose
// list goes on past that page says how: the addresses of the rest (also), or
// the shape of its "next page" link's query (nextPage). Look for both when
// adding a club: a page, a month tab or a "load more" hid Savaya's nights
// after 11 March and Zumana's HUGEL (1 Dec 2026).
//
// A club whose page carries schema.org Event data needs no more. A club
// that lists its nights as plain text names its reader in event-lists.mjs
// (list). A club whose names carry a subtitle after the act ("MAHMUT ORHAN |
// SEASON OPENING 2026") names the rule that keeps the act (actName). A club
// whose one-night pages state the night's time as text, not in the Event
// data, names the reader of that time (nightTime). A venue that also lists
// markets, sport or conferences says where each item of its list starts and
// which label the venue puts on its music (only); the rest is never read.
// Where a page has no label but its names tell, skip names what is not a show.
//
// A page that covers many venues (a promoter, a listings page) lists the
// trip's venues it may name (places), and its reader says where each show is
// (placeNamed in events.mjs). Its own venue is then only its name in
// "failed". A source whose linked pages hold several shows each, such as a
// tour's dates, or that have no Event data, names the reader of those pages
// (showsOn). A source whose page is a JSON feed of the links to them says so
// (feed). A party that is itself the show, so its name is its venue's ("Half
// Moon Festival"), is kept (parties). A JSON feed that answers only a
// request for JSON names the Accept header its own page sends (accept).
// Checked from a Mac from 23 Nov 2026 on; README.md lists every club in
// data/places.json, what its page showed, and why a club is not read.

import { plainHttps } from "./sites.mjs";
import { readCafeDelMarBali, readCafeDelMarPhuket, readCeLaVi, readDesaKitsune, readDoorsOpen, readFullMoonParty, readKlymax, readEventsCalendar, readConcerts50, readFuzzy, readMarquee, readPica, readPotatoHead, readRiviera, readRoundhouse, readTechnoAirlines, readUntitled, readZumana } from "./event-lists.mjs";
import { readBaligasm, readBarfunkNight, readGoabase, readHalfMoon, readMixmagAsia, readPhuketNet, readRetoxSessions, readSamuiTravelHub, readWaterfall, readZamna, readZouk } from "./event-lists.mjs";
import { readAplusHanoi, readAplusSaigon, readCineSaigon } from "./event-lists.mjs";
import { readHelixPay } from "./event-lists.mjs";

export const SOURCES = [
  {
    venue: "Savaya",
    destination: "bali",
    area: "Uluwatu",
    // The calendar has no event data of its own; each night's page has one
    // Event, and the calendar links to the nights by date.
    url: "https://www.savaya.com/event-calendar",
    eventPages: /^\/event-calendar\/[a-z]+-\d{1,2}-\d{4}$/,
    // 100 nights to a page, so the nights after about three months are on the next one.
    nextPage: /^\?[0-9a-z]+_page=\d+$/,
    // Its Event data has no time; the night's page says "Doors Open at 3:00 pm".
    nightTime: readDoorsOpen,
  },
  {
    venue: "Illuzion Phuket",
    destination: "phuket",
    area: "Patong",
    // The list of coming nights carries one Event per night.
    url: "https://www.illuzionphuket.com/events/list/",
  },
  {
    venue: "Zouk",
    destination: "singapore",
    area: "Clarke Quay",
    // Its Event data holds only the next ten nights; its cards go on to the last night announced.
    url: "https://zoukgroup.com/singapore/events/",
    list: readZouk,
  },
  { venue: "Café del Mar Phuket", destination: "phuket", area: "Kamala", url: "https://phuket.cafedelmar.com/events", list: readCafeDelMarPhuket },
  // The home page's highlights; sg.celavi.com/events answers 404.
  { venue: "CÉ LA VI", destination: "singapore", area: "Marina Bay", url: "https://sg.celavi.com/", list: readCeLaVi },
  // The next two weeks or so.
  { venue: "Klymax", destination: "bali", area: "Seminyak", url: "https://klymax.co/", list: readKlymax },
  { venue: "Café del Mar Bali", destination: "bali", area: "Canggu", url: "https://www.cafedelmarbali.co.id/whats-on", list: readCafeDelMarBali },
  { venue: "Desa Kitsuné", destination: "bali", area: "Canggu", url: "https://desakitsune.com/events", list: readDesaKitsune },
  // Savaya's beach club in Kuta, opened August 2026 (owner, 26 Nov 2026: "Zumana Bali"). Its page holds the next 20
  // nights only; the feed behind its month tabs holds January to March 2027.
  { venue: "Zumana Bali", destination: "bali", area: "Kuta", url: zumanaMonth(1), also: [zumanaMonth(2), zumanaMonth(3)], list: readZumana },
  // The feed its "What's on" page loads, music only: from today to six months ahead.
  { venue: "Potato Head", destination: "bali", area: "Seminyak", url: "https://seminyak.potatohead.co/api/cached/experiences?type=Event&categories=music", list: readPotatoHead },
  // The feed its events page loads, for nights from 25 Jan 2027 (00:00 in Singapore) on, the window's first day.
  {
    venue: "Marquee",
    destination: "singapore",
    area: "Marina Bay",
    url: "https://taogroup.com/wp-json/wp/v2/events?event_venue%5B%5D=824&filter%5Bmeta_key%5D=event_start_date&filter%5Bmeta_compare%5D=%3E%3D&filter%5Bmeta_value%5D=1800806400000&filter%5Borderby%5D=meta_value&filter%5Border%5D=asc&per_page=60&_fields=link,acf.event_title,acf.event_start_date",
    list: readMarquee,
  },
  // The party's schedule site; the seed names the venue Haad Rin Beach.
  { venue: "Haad Rin Beach", destination: "kohPhangan", area: "Haad Rin", url: "https://fullmoonparty-thailand.com/schedules/", list: readFullMoonParty },
  // One Event per coming night (/events answers with a redirect to /events/). Names carry a
  // subtitle: "MINISTRY OF SOUND | NEW YEAR’S EVE".
  { venue: "CLUB SEEN", destination: "kohSamui", area: "Chaweng", url: "https://www.seenbeachclubsamui.com/events/", actName: actBeforeBar },
  // One Event per night on sale, all on this page. Names end with the date: "Rebeca Ark | Saturday 5 December 2026".
  // A night with no act yet is named after the club, so the check leaves it out (isHouseNight in events.mjs).
  { venue: "Mustache Bangkok", destination: "bangkok", area: "Silom", url: "https://mustachebangkok.com/tickets/", actName: actBeforeBar },
  ...australia(),
  ...asia(),
  ...vietnam(),
  ...philippines(),
];

/**
 * The act in a night's name that adds a subtitle after a bar, so the list
 * reads "MAHMUT ORHAN", and the same act on two nights counts as one name.
 *
 * Inputs: name, the night's name as read, entities decoded.
 * Output: the words before the first "|", trimmed; the whole name when
 *   there is no bar or nothing before it.
 * Examples (each is a test in events.test.mjs):
 *   actBeforeBar("MAHMUT ORHAN | SEASON OPENING 2026") → "MAHMUT ORHAN"
 *   actBeforeBar("Rebeca Ark | Saturday 5 December 2026") → "Rebeca Ark"
 *   actBeforeBar("AFRODISE")                           → "AFRODISE"
 *   actBeforeBar("| NEW YEAR’S EVE")                   → "| NEW YEAR’S EVE"   (no act before the bar)
 */
export function actBeforeBar(name) {
  const act = name.split("|")[0].trim();
  return act || name;
}

/**
 * The act in a name as ticket sellers, promoters and listings write it, with the presenter, country, tour, city, venue and date taken
 * off, so it reads as the trip lists it.
 *
 * Inputs: name, the show's name as read, entities decoded; venue, the
 *   trip's name for the venue.
 * Output: the act, or the whole name when nothing would be left. What
 *   follows "presents" or "pres." is the act, unless it is a tour; then the
 *   presenter is. What follows a dash, a comma or "@" goes only when it
 *   says a tour, a city, a weekday or a date: "Charlie Sparks - Elektra" stays.
 * Examples (each is a test in events.test.mjs):
 *   actAlone("OASIS PRESENTS FISH56OCTAGON (UK) – Saturday, 30th January 2027")      → "FISH56OCTAGON"
 *   actAlone("OASIS presents BEN HEMSLEY (BEBÉ) – Sunday 31st Janaury")              → "BEN HEMSLEY (BEBÉ)"
 *   actAlone("CHICANE - 30 YEAR ANNIVERSARY TOUR @ IVY, SYDNEY", "Ivy")              → "CHICANE"
 *   actAlone("Andre Soueid presents the 11:11 Tour - Ivy Sydney", "Ivy")             → "Andre Soueid"
 *   actAlone("SWIM Australia 2027 (Live With Orchestra)")                            → "SWIM"
 *   actAlone("CAKE // Perth // An Evening With // The Ice Cream Factory // 18+")     → "CAKE"
 *   actAlone("Intercell x Novel at White Bay Power Station", "White Bay Power Station") → "Intercell x Novel"
 *   actAlone("Charlie Sparks - Elektra")                                             → "Charlie Sparks - Elektra"
 *   actAlone("Baby J (Sunset Set)", "Savaya")                                        → "Baby J"
 *   actAlone("Retox Sessions proudly presents LATMUN at Baccarat", "Baccarat")       → "LATMUN"
 *   actAlone("Ồn Ào presents Oppidan (UK) - Hà Nội")                                 → "Oppidan"
 *   actAlone("FU (TKY) and Jadalareign (NYC) Live in Nokal", "Nokal")                → "FU and Jadalareign"
 *   actAlone("DANGA: Live in Manila", "Nokal")                                       → "DANGA"
 *   actAlone("Sydney")                                                           → "Sydney"   (nothing else in the name)
 */
export function actAlone(name, venue = "") {
  const cities = "sydney|melbourne|brisbane|perth|fremantle|australia|hanoi|ha noi|hà nội|saigon|sai gon|sài gòn|ho chi minh city|hcmc|metro manila|manila|makati|mnl";
  const extra = `\\btour\\b|\\b(?:${cities}|syd|mel|bne)\\b|\\b20\\d\\d\\b|\\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\\b|\\b\\d{1,2}(?:st|nd|rd|th)\\b`;
  // NFKC turns the bold letters some names are written in into plain ones.
  const whole = name.normalize("NFKC").replace(/[®™]/g, "").trim();
  let act = actBeforeBar(whole.replace(/\s*\/\/\s*/g, " | "));
  const [, presenter, presented] = act.match(/^(.+?)\s+pres(?:ents\b|\.|\b):?\s+(.+)$/i) ?? [];
  if (presented) act = /\btour\b/i.test(presented) ? presenter : presented;
  act = act
    .replace(/\s*(?:\([A-Z]{2,3}\)|\[[A-Z]{2,3}\]|\[\s*\])/g, "")
    .replace(new RegExp(`\\s*[([](?:live\\b[^)\\]]*|sunset set|${cities})[)\\]]`, "gi"), "")
    .replace(new RegExp(`(?:\\s+[-–—]+|\\s*,|\\s+@)\\s+(?=[^-–—]*(?:${extra})).*$`, "i"), "")
    .trim();
  const at = venue && `|(?:\\s+(?:@|at|live (?:in|at)|[-–—]+))?\\s+${venue.replace(/[^\p{L}\p{N}\s]/gu, "\\$&")}`;
  const tail = new RegExp(`(?:[\\s,–-]+20\\d\\d|(?:[\\s,:–-]+live in)?[\\s,–-]+(?:${cities})${at})$`, "i");
  while (tail.test(act)) act = act.replace(tail, "").trim();
  return act || whole;
}

/**
 * Says whether the check may open an address for a source: the source's own
 * host, over https, and nothing else. Every page and every redirect is asked.
 *
 * Inputs: source, one of SOURCES; address, an absolute address.
 * Output: true or false.
 * Examples (checked through events.test.mjs):
 *   onSourceSite(savaya, "https://www.savaya.com/event-calendar/february-13-2027") → true
 *   onSourceSite(savaya, "http://www.savaya.com/event-calendar")                   → false (not https)
 *   onSourceSite(savaya, "https://whatsform.com/ek7dt5")                           → false
 */
export function onSourceSite(source, address) {
  return plainHttps(address)?.hostname === new URL(source.url).hostname;
}

// ---- Australia (checked 1 Dec 2026) ----

// Every venue of the trip in Australia, as data/places.json names it. aliases are the other names the pages use.
function australianPlaces() {
  return [
    ...inCity("sydney", [
      ["Ivy", "Sydney CBD"],
      ["Carriageworks", "Eveleigh"],
      ["Greenwood Hotel", "North Sydney"],
      ["Roundhouse", "Kensington", "UNSW Roundhouse"],
      ["Home The Venue", "Darling Harbour"],
      ["White Bay Power Station", "Rozelle"],
      ["Hordern Pavilion", "Moore Park"],
      ["Sydney Showground", "Sydney Olympic Park", "Sydney Showgrounds"],
      ["The Domain", "Sydney CBD"],
      ["Selina's", "Coogee"],
      ["Café del Mar Sydney", "Darling Harbour", "Café del Mar"],
    ]),
    ...inCity("melbourne", [
      ["The Timber Yard", "Port Melbourne"],
      ["Revolver Upstairs", "Prahran"],
      ["Riviera Beach Club", "Elwood", "Riva", "Riviera Balcony", "Riviera Pavilion"],
      ["PICA", "Port Melbourne"],
      ["The Wool Store", "West Footscray"],
      ["Flemington Racecourse", "Flemington"],
      ["Point Ormond Reserve", "Elwood"],
      ["Royal Botanic Gardens Melbourne", "South Yarra"],
      ["Chasers", "South Yarra", "Chasers Nightclub"],
      ["The Underpass", "West Melbourne", "The Underpass Melbourne"],
      ["Northcote Theatre", "Northcote"],
      ["Preston Warehouse", "Preston"],
      ["The Third Day", "North Melbourne"],
    ]),
    ...inCity("perth", [
      ["Port Beach Brewery", "North Fremantle"],
      ["Ice Cream Factory", "Northbridge"],
      ["The Court", "Northbridge", "The Court Hotel"],
      ["Ozone Reserve", "East Perth"],
      ["Langley Park", "East Perth"],
      ["Esplanade Park", "Fremantle"],
    ]),
    ...inCity("brisbane", [
      ["Summa House", "Fortitude Valley"],
      ["OASIS Brisbane", "Brisbane City"],
      ["Superordinary", "Hamilton"],
      ["Gateway Bridge Underpass", "Eagle Farm"],
      ["South Bank Cultural Forecourt", "South Bank"],
      ["Felons Barrel Hall", "Fortitude Valley"],
      ["Fortitude Music Hall", "Fortitude Valley"],
      ["Brisbane Showgrounds", "Bowen Hills", "RNA Showgrounds"],
    ]),
  ];
}

// The pages that announce the nights there. When two list the same name on the same night, the first one is kept, so
// the venues' own pages come first, then the promoters and the listings.
function australia() {
  const places = australianPlaces();
  const australian = (name) => places.find(({ venue }) => venue === name);
  const concerts50 = (name, page) => ({ ...australian(name), url: `https://concerts50.com/venues/australia/${page}`, list: readConcerts50, actName: actAlone });
  const season = "start_date=2027-01-25&end_date=2027-03-31&per_page=50";
  return [
    // Moshtix, which sells most of these venues' tickets, refuses the check's server, so each venue is read elsewhere.
    { ...australian("Roundhouse"), url: "https://www.arc.unsw.edu.au/roundhouse/whats-on", list: readRoundhouse, actName: actAlone },
    { ...australian("PICA"), url: "https://pica.melbourne/events", list: readPica, actName: actAlone },
    {
      ...australian("Superordinary"),
      // One card per event, the coming ones first, then the archive; each card links to a page with one Event. A card
      // says "Live Music", "Market", "Sport", "Workshop", "Gallery" or "Event". All 128 cards are in the page's first
      // 174 KB; the rest of its 432 KB repeats them as script data, so the size limit cuts no card.
      url: "https://superordinary.com.au/events",
      only: { item: /<a\b[^>]*\bhref="\/events\//, label: /<span class="pill">Live Music</ },
      // Every music night's page is opened, the archive's too: some addresses end in the year and some do not, so a
      // pattern with the year would miss nights. Each page's own date keeps the archive out.
      eventPages: /^\/events\/[a-z0-9-]+$/,
    },
    {
      ...australian("The Timber Yard"),
      // One Event per item, all on this page. The item around it has the label the page's own filter uses: "Live
      // Music", "Others" (a gin festival, a conference) or "Expo".
      url: "https://www.thetimberyard.com.au/events/upcoming-events",
      only: { item: /<div role="listitem" class="event_event_item\b/, label: /fs-cmsfilter-field="event">Live Music</ },
      actName: actAlone,
    },
    { ...australian("Riviera Beach Club"), url: "https://rivierabeachclub.com.au/unforgettable-events/", list: readRiviera, actName: actAlone },
    {
      ...australian("OASIS Brisbane"),
      // The feed behind its events page. A guest's night is "OASIS presents …" or "OASIS x …". Any other night named
      // after the boat, a cruise and a boat party have no act.
      url: `https://oasiscruising.com.au/wp-json/tribe/events/v1/events?${season}`,
      list: readEventsCalendar,
      skip: /^oasis (?!presents\b|x\b)|\bcruise\b|\bboat party\b/i,
      actName: actAlone,
    },
    {
      venue: "Untitled Group",
      places,
      // A promoter. The list has one item per tour, the coming ones first, with the date of its last show; each tour's
      // page names the date and venue of each show. The list's second page holds past tours only.
      url: "https://untitledgroup.com.au/events-tours",
      only: { item: /<div\b[^>]*\bclass="upcoming_event\b/, label: /class="event_date">[^<]* 2027</ },
      eventPages: /^\/events-tours\/[a-z0-9-]+$/,
      showsOn: readUntitled,
      actName: actAlone,
    },
    // A promoter with nights at Ivy, The Timber Yard, the Roundhouse and other venues: all its events are on one page.
    { venue: "Fuzzy", places, url: "https://fuzzy.com.au/events/", list: readFuzzy, actName: actAlone },
    // A listings site with one page per venue. PICA's and the Roundhouse's own pages list their shows better (its PICA
    // page has two shows that PICA's does not), so they are not read here.
    concerts50("Ivy", "sydney/ivy-sydney"),
    concerts50("Carriageworks", "sydney/carriageworks"),
    concerts50("Greenwood Hotel", "north-sydney/greenwood-hotel"),
    concerts50("Home The Venue", "sydney/home-the-venue"),
    concerts50("The Timber Yard", "port-melbourne/the-timber-yard"),
    concerts50("Revolver Upstairs", "prahran/revolver-nightclub"),
    concerts50("Riviera Beach Club", "elwood/riviera-beach-club"),
    concerts50("The Court", "perth/the-court-hotel"),
    // Club nights in each city, one page a month: the only open page with most of Port Beach Brewery's nights. The
    // page of a whole city is cut off before the season for Sydney and Melbourne.
    ...["sydney", "melbourne", "perth", "brisbane"].flatMap((city) => listedMonths(city, places)),
    // A Perth magazine's gig guide, for the Ice Cream Factory's other nights.
    {
      venue: "X-Press Magazine",
      places: places.filter(({ destination }) => destination === "perth"),
      url: `https://xpressmag.com.au/wp-json/tribe/events/v1/events?${season}`,
      list: readEventsCalendar,
      actName: actAlone,
    },
  ];
}

// ---- Asia, added 1 Dec 2026 ----

// The trip's venues that a page covering several venues may name, as data/places.json names them. aliases are the
// other names the pages use. Singapore's clubs and Koh Samui's are read on their own pages.
function asianPlaces() {
  return [
    ...inCity("bali", [
      ["Savaya", "Uluwatu", "Savaya Bali"],
      ["Single Fin", "Uluwatu", "Single Fin Bali"],
      ["Ulu Cliffhouse", "Uluwatu", "Ulu Cliffhouse Bali"],
      ["El Kabron", "Uluwatu", "El Kabron Bali"],
      ["Atlas Super Club", "Canggu", "Atlas Superclub"],
      ["Atlas Beach Club", "Canggu", "Atlas Beach Fest"],
      ["Desa Kitsuné", "Canggu", "Desa Ketsuné", "Ina Ré at Desa Kitsuné"],
      ["Café del Mar Bali", "Canggu", "Café del Mar"],
      ["FINNS Beach Club", "Canggu", "FINNS", "FINNS Bali"],
      ["La Brisa", "Canggu", "La Brisa Bali"],
      ["Klymax", "Seminyak", "Klymax Discotheque", "Potato Head Klymax Discotheque"],
      ["Potato Head", "Seminyak", "Desa Potato Head", "Potato Head Beach Club"],
      ["Mrs Sippy", "Seminyak", "Mrs Sippy Bali"],
      ["Zumana Bali", "Kuta", "Zumana"],
    ]),
    ...inCity("bangkok", [
      ["AETHER", "Silom", "Æther BKK", "Æther", "Aether BKK", "Aether Bangkok"],
      ["Sphere Hall", "Phrom Phong"],
      ["Baccarat", "Phrom Phong", "Baccarat Bangkok"],
      ["APT 101", "Asok", "APT101", "APT. 101"],
      ["Mustache Bangkok", "Silom", "Mustache"],
      ["ONYX Bangkok", "RCA", "ONYX"],
      ["LEVELS", "Nana", "Levels Club", "Levels Club & Lounge", "Levels Bangkok"],
      ["FVTURE", "RCA", "FVTURE Bangkok"],
      ["Bar Temp.", "Chinatown"],
    ]),
    ...inCity("phuket", [
      ["Armania Phuket", "Patong", "Armania"],
      ["Illuzion Phuket", "Patong", "Illuzion"],
      ["Café del Mar Phuket", "Kamala", "Café del Mar"],
      ["Yona Beach Club", "Patong", "Yona", "Yona Beach", "Yona Beach Club Phuket"],
      ["XANA Beach Club", "Bang Tao", "XANA", "Xana Beach", "XANA Beach Club Phuket"],
      ["Maya Beach Club", "Bang Tao", "Maya Beach Club Phuket"],
      ["Barra Cuda Beach Club", "Patong", "Barra Cuda", "Barra Cuda Phuket"],
      ["Baba Beach Club", "Natai", "Baba Beach Club Phuket", "Baba Beach Club Natai"],
      ["Yeden Gardens", "Natai", "Yeden"],
    ]),
    ...inCity("kohPhangan", [
      ["Jungle Experience", "Ban Tai", "Jungle Experience Venue", "Jungle Experience Koh Phangan"],
      ["Waterfall Party", "Ban Tai", "Waterfall"],
      ["Hidden Paradise", "Ban Tai"],
      ["Eden Garden", "Haad Yuan"],
      ["Lost Jungle"],
      ["Stayfly", "Wok Tum", "Stayfly Studio"],
    ]),
  ];
}

// The pages that announce the nights there, in australia()'s order: the venues' own pages, the promoters, then the
// listings.
function asia() {
  const asian = (destination) => asianPlaces().filter((place) => place.destination === destination);
  return [
    // Armania's own group. Its events page is too slow, so its feed gives the ten latest nights' pages.
    {
      venue: "Armania Phuket",
      destination: "phuket",
      area: "Patong",
      url: "https://www.barfunkphuket.com/wp-json/wp/v2/barfunk_event?per_page=10&_fields=link",
      feed: true,
      eventPages: /^\/events\/[a-z0-9-]+\/$/,
      showsOn: readBarfunkNight,
      actName: actAlone,
    },
    // A page per month, with one Event a day: its weekly parties ("Zaro Sundays") too, so most are house nights.
    ...["01", "02", "03"].map((month) => ({
      venue: "Barra Cuda Beach Club", destination: "phuket", area: "Patong", url: `https://www.barracudaphuket.com/events/?date=2027-${month}`,
    })),
    // Koh Phangan's parties are the shows, so a night named only after its party is kept.
    { venue: "Waterfall Party", destination: "kohPhangan", area: "Ban Tai", url: "https://api.waterfallpartykohphangan.com/events", list: readWaterfall, parties: true },
    { venue: "Half Moon Festival", destination: "kohPhangan", area: "Ban Tai", url: "https://www.halfmoonfestival.com/2026-dates", also: ["https://www.halfmoonfestival.com/2027-dates"], list: readHalfMoon, parties: true },
    // Promoters: Zamna's festival at Yeden Gardens; Retox Sessions at Sphere Hall, ONYX, Baccarat and Mustache.
    { venue: "Zamna Phuket", places: asian("phuket"), url: "https://zamnafestival.com/events/zamna-phuket", list: readZamna },
    { venue: "Retox Sessions", places: asian("bangkok"), url: "https://retoxsessions.com/all-events/", list: readRetoxSessions, actName: actAlone },
    // Listings. In Bali each has nights the other lacks: Juno at Desa Kitsuné, HUGEL at Zumana. Techno Airlines has
    // what is on Resident Advisor, which refuses the check. Mixmag Asia posts nights at clubs such as LEVELS.
    ...["january", "february", "march"].map((month) => ({
      venue: `Baligasm (${month})`, places: asian("bali"), url: `https://baligasm.com/events/${month}-2027`, list: readBaligasm, actName: actAlone,
    })),
    ...["bali", "bangkok", "phuket"].flatMap((city) => listedMonths(city, asian(city))),
    { venue: "Mixmag Asia", places: asian("bangkok"), url: "https://mixmag.asia/events/thailand", list: readMixmagAsia, actName: actAlone },
    { venue: "Phuket.net", places: asian("phuket"), url: "https://www.phuket.net/events/", list: readPhuketNet, actName: actAlone },
    { venue: "Koh Samui Travel Hub", places: asian("kohPhangan"), url: "https://www.kohsamuitravelhub.com/events/", list: readSamuiTravelHub, parties: true },
    { venue: "Goabase", places: asian("kohPhangan"), url: "https://www.goabase.net/api/party/json/?country=TH&limit=200", list: readGoabase, parties: true },
  ];
}
// ---- end of Asia, added 1 Dec 2026 ----

// ---- Vietnam, added 1 Dec 2026 (design/app/README.md, exception 59) ----

// The trip's five venues in Vietnam, as data/places.json names them. aliases are the other names the pages use.
function vietnamesePlaces() {
  return [
    ...inCity("hoChiMinhCity", [
      ["APLUS Saigon", "Cau Ong Lanh", "A+ Saigon", "APLUS Club Saigon"],
      ["Ciné Saigon", "Ben Thanh", "Ciné", "Cine Saigon Club"],
      ["Luu Bar", "Binh Thanh", "Lưu Bar", "Luu Club", "Luu Bar Saigon"],
    ]),
    ...inCity("hanoi", [
      ["APLUS Hanoi", "Ba Dinh", "A+ Hanoi", "APLUS Club", "APLUS Club Hanoi"],
      ["Unmute", "Hoan Kiem", "Unmute Hanoi", "Unmute Club"],
    ]),
  ];
}

// The clubs' own pages first, then the listings, in australia()'s order. Luu Bar and Unmute have no page of their
// own that lists nights; Techno Airlines has what they post on Resident Advisor, which refuses the check.
function vietnam() {
  const places = vietnamesePlaces();
  const vietnamese = (name) => places.find(({ venue }) => venue === name);
  return [
    // The feed its tickets page loads, every night it has held, newest first; it answers 403 to a browser's Accept.
    { ...vietnamese("APLUS Saigon"), url: "https://aplussaigon.com/api/events", accept: "application/json", list: readAplusSaigon, actName: actBeforeBar },
    // Ten cards a page, newest post first: a night posted early can fall to the second page.
    { ...vietnamese("Ciné Saigon"), url: "https://cinesaigon.vn/event/", also: ["https://cinesaigon.vn/event/page/2/"], list: readCineSaigon, actName: actBeforeBar },
    // Its ticketed headline nights, six a page; "Load More" opens the next page.
    { ...vietnamese("APLUS Hanoi"), url: "https://aplushanoi.com/events-calendar/", also: ["https://aplushanoi.com/events-calendar/2/"], list: readAplusHanoi, actName: actAlone },
    ...listedMonths("hoChiMinhCity", places, "ho-chi-minh-city"),
    ...listedMonths("hanoi", places),
  ];
}
// ---- end of Vietnam, added 1 Dec 2026 ----

// ---- The Philippines, added 13 Dec 2026 (design/app/README.md, exception 71) ----

// The trip's four venues in Metro Manila, as data/places.json names them. aliases are the other names the pages use.
function philippinePlaces() {
  return inCity("manila", [
    ["Octopus", "Poblacion", "Octopus Makati", "OCTOPUS"],
    ["Nokal", "Legazpi Village", "Nokal Manila", "Nokal Discotheque"],
    ["Apotheka", "Poblacion", "Apotheka Manila"],
    ["Puerta Real Gardens", "Intramuros", "Puerta Réal Gardens"],
  ]);
}

// The clubs' own pages first, then the listings, in australia()'s order. Octopus, Nokal and UNKNWN sell every night on
// a HelixPay shop, whose page holds all of them, past ones too, so one page is the whole list; a night with a ticket on
// sale has that ticket's picture. Apotheka's shop holds no dates; Techno Airlines lists its nights, and UNKNWN's too if
// it ever does.
function philippines() {
  const places = philippinePlaces();
  const philippine = (name) => places.find(({ venue }) => venue === name);
  return [
    // Nokal's own site has one Event per coming night, each with its poster and times, so it comes before its shop.
    { ...philippine("Nokal"), url: "https://nokal.ph/", actName: actAlone },
    { ...philippine("Octopus"), url: "https://octopusmakati.helixpay.ph/", list: readHelixPay, actName: actAlone },
    { ...philippine("Nokal"), url: "https://nokal.helixpay.ph/", list: readHelixPay, actName: actAlone },
    // A promoter whose parties move; only those at a trip venue are read (its anniversaries at Puerta Real Gardens).
    { venue: "UNKNWN", places, url: "https://unknwn.life/", list: readHelixPay, actName: actAlone },
    // Techno Airlines files Makati's clubs under Makati and the old city under Manila.
    ...listedMonths("manila", places, "makati", "makati"),
    ...listedMonths("manila", places),
  ];
}
// ---- end of the Philippines, added 13 Dec 2026 ----

// The venues of one destination, each written as [venue, area, ...aliases].
function inCity(destination, venues) {
  return venues.map(([venue, area, ...aliases]) => ({ venue, destination, area, aliases }));
}

// A city's club nights at Techno Airlines, one page a month for the window, at those of the places in that city.
// slug is the city in the site's addresses when it is not the destination's id ("ho-chi-minh-city"), and label names
// the pages in "failed" when a destination has two cities on the site (Manila's "makati" pages).
function listedMonths(city, places, slug = city, label = city) {
  return ["2027-01", "2027-02", "2027-03"].map((month) => ({
    venue: `Techno Airlines (${label} ${month})`,
    places: places.filter(({ destination }) => destination === city),
    url: `https://www.technoairlines.com/events/${slug}/${month}`,
    list: readTechnoAirlines,
    actName: actAlone,
  }));
}

// One month of 2027 in Zumana's feed; a month has at most 31 nights.
function zumanaMonth(month) {
  return `https://zumanabali.com/api/events?year=2027&month=${month}&page=1&load=50`;
}
