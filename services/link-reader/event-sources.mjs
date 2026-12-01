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
// tour's dates, names the reader of those pages (showsOn).
// Checked from a Mac from 23 Nov 2026 on; README.md lists every club in
// data/places.json, what its page showed, and why a club is not read.

import { plainHttps } from "./sites.mjs";
import { readCafeDelMarBali, readCafeDelMarPhuket, readCeLaVi, readDesaKitsune, readDoorsOpen, readFullMoonParty, readKlymax, readEventsCalendar, readMarquee, readMoshtix, readPotatoHead, readRiviera, readTechnoAirlines, readUntitled, readZumana } from "./event-lists.mjs";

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
    // One Event per night, but only for the next ten or so nights, so a
    // February or March act shows up about a week before it plays.
    url: "https://zoukgroup.com/singapore/events/",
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
  // The feed its events page loads, for nights from 1 Feb 2027 (00:00 in Singapore) on.
  {
    venue: "Marquee",
    destination: "singapore",
    area: "Marina Bay",
    url: "https://taogroup.com/wp-json/wp/v2/events?event_venue%5B%5D=824&filter%5Bmeta_key%5D=event_start_date&filter%5Bmeta_compare%5D=%3E%3D&filter%5Bmeta_value%5D=1801411200000&filter%5Borderby%5D=meta_value&filter%5Border%5D=asc&per_page=60&_fields=link,acf.event_title,acf.event_start_date",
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
 * The act in a name as Australian ticket sellers, promoters and listings
 * write it, with the presenter, country, tour, city, venue and date taken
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
 *   actAlone("Sydney")                                                               → "Sydney"   (nothing else in the name)
 */
export function actAlone(name, venue = "") {
  const cities = "sydney|melbourne|brisbane|perth|fremantle|australia";
  const extra = `\\btour\\b|\\b(?:${cities}|syd|mel|bne)\\b|\\b20\\d\\d\\b|\\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\\b|\\b\\d{1,2}(?:st|nd|rd|th)\\b`;
  // NFKC turns the bold letters some names are written in into plain ones.
  const whole = name.normalize("NFKC").replace(/[®™]/g, "").trim();
  let act = actBeforeBar(whole.replace(/\s*\/\/\s*/g, " | "));
  const [, presenter, presented] = act.match(/^(.+?)\s+pres(?:ents\b|\.|\b):?\s+(.+)$/i) ?? [];
  if (presented) act = /\btour\b/i.test(presented) ? presenter : presented;
  act = act
    .replace(/\s*(?:\([A-Z]{2,3}\)|\[[A-Z]{2,3}\]|\[\s*\])/g, "")
    .replace(new RegExp(`\\s*[([](?:live\\b[^)\\]]*|${cities})[)\\]]`, "gi"), "")
    .replace(new RegExp(`(?:\\s+[-–—]+|\\s*,|\\s+@)\\s+(?=[^-–—]*(?:${extra})).*$`, "i"), "")
    .trim();
  const at = venue && `|(?:\\s+(?:@|at|[-–—]+))?\\s+${venue.replace(/[^\p{L}\p{N}\s]/gu, "\\$&")}`;
  const tail = new RegExp(`(?:[\\s,–-]+20\\d\\d|(?:[\\s,–-]+live in)?[\\s,–-]+(?:${cities})${at})$`, "i");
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
  const inCity = (destination, venues) => venues.map(([venue, area, ...aliases]) => ({ venue, destination, area, aliases }));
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
// the ticket seller comes first (it gives the times and a picture), then the venues' own pages, the promoter and the
// listings.
function australia() {
  const places = australianPlaces();
  const australian = (name) => places.find(({ venue }) => venue === name);
  const moshtix = (name, page) => ({ ...australian(name), url: `https://www.moshtix.com.au/v2/venues/${page}`, list: readMoshtix, actName: actAlone });
  const listedMonth = (city, month) => ({
    venue: `Techno Airlines (${city} ${month})`,
    places: places.filter(({ destination }) => destination === city),
    url: `https://www.technoairlines.com/events/${city}/${month}`,
    list: readTechnoAirlines,
    actName: actAlone,
  });
  const season = "start_date=2027-01-25&end_date=2027-03-31&per_page=50";
  return [
    // Each venue's page at its ticket seller: all its shows on sale, on one page (44 at the busiest one checked).
    moshtix("Ivy", "ivy/1914"),
    moshtix("Carriageworks", "carriageworks-nsw/925"),
    moshtix("Greenwood Hotel", "greenwood-hotel/183"),
    moshtix("Roundhouse", "roundhouse-sydney/756"),
    moshtix("Home The Venue", "home-the-venue/343"),
    moshtix("The Timber Yard", "the-timber-yard/7545"),
    moshtix("Revolver Upstairs", "revolver-upstairs-melbourne/651"),
    moshtix("Riviera Beach Club", "riviera-beach-club/9206"),
    moshtix("PICA", "port-melbourne-industrial-centre-for-the-arts-pica/8896"),
    moshtix("Ice Cream Factory", "the-ice-cream-factory/10624"),
    moshtix("The Court", "the-court-wa/7393"),
    moshtix("Summa House", "summa-house/9120"),
    {
      ...australian("Superordinary"),
      // One card per event, the coming ones first, then the archive; each card links to a page with one Event. A card
      // says "Live Music", "Market", "Sport", "Workshop", "Gallery" or "Event". All 128 cards are in the page's first
      // 174 KB; the rest of its 432 KB repeats them as script data, so the 512 KB limit cuts no card.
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
    // Club nights in each city, one page a month: the only open page with most of Port Beach Brewery's nights. The
    // page of a whole city is cut off before the season for Sydney and Melbourne.
    ...["sydney", "melbourne", "perth", "brisbane"].flatMap((city) => ["2027-01", "2027-02", "2027-03"].map((month) => listedMonth(city, month))),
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

// One month of 2027 in Zumana's feed; a month has at most 31 nights.
function zumanaMonth(month) {
  return `https://zumanabali.com/api/events?year=2027&month=${month}&page=1&load=50`;
}
