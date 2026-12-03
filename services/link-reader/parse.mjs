// Reads what a friend needs from a fetched page: a listing's name, area,
// size and photo, or a post's title and picture. Pure: no network, no clock.
// It knows the page shapes of Airbnb, Booking.com, Instagram and TikTok; which
// hosts may be fetched is sites.mjs's business, not this file's.

const MAX_TEXT = 200;

/**
 * Reads a place to stay from an Airbnb or Booking.com page, so the Add a place
 * sheet can fill in the listing for the friend.
 *
 * Inputs:
 *   html, the page as fetched (the first 512 KB is enough; the tags sit in
 *     the head).
 *   url, the address the page came from, after redirects; relative photo
 *     addresses resolve against it.
 *
 * Output: { name, photoUrl?, area?, sleeps? } when the page names the listing.
 *   photoUrl is always an absolute https address; area is the town the site
 *   names; sleeps is the number of guests. An Airbnb room adds what its
 *   preview title and its schema.org data state (airbnbListing): bedrooms?,
 *   beds?, baths?, rating? (stars, 0 to 5), reviewCount?, isNew? (true when
 *   Airbnb shows "New" in place of a rating) and photos? (two to six of the
 *   room's own pictures). Each is left out when the page does not state it
 *   plainly; none is guessed. Nothing is read about the position, the
 *   address, the reviews' words or the host. null when the page names
 *   nothing, as a challenge page or a login wall does; the caller treats
 *   that as unreadable.
 *
 * Examples (the saved pages are in fixtures/; parse.test.mjs runs each):
 *   parseListing(<fixtures/airbnb-listing-kuta.html>, "https://www.airbnb.com/rooms/1644721404154005153")
 *     → { name: "Luxury 4BR Tropical Oasis Huge Pool walk to Beach", area: "Kuta", sleeps: 8, bedrooms: 4, beds: 4,
 *         baths: 3, rating: 4.88, reviewCount: 26, photoUrl: "https://a0.muscache.com/…/b1a23aab-….jpeg?im_w=720&…",
 *         photos: [the first six of the page's eight, in its order, sized as photoUrl] }
 *   an og:title "Guesthouse in Canggu · ★New · Studio · 1 bed · 1.5 shared baths"
 *     → { …, beds: 1, baths: 1.5, isNew: true }   ("Studio" gives no bedrooms)
 *   parseListing(<fixtures/airbnb-listing.html>, "https://www.airbnb.com/rooms/1041153373514809459")
 *     → { name: "Las Palmas Uluwatu", area: "South Kuta", sleeps: 2, bedrooms: 1, beds: 1, baths: 1, rating: 4.97,
 *         photoUrl: "https://a0.muscache.com/im/pictures/hosting/Hosting-1041153373514809459/original/49848837-19bf-461b-a986-d31aa73f021a.jpeg?im_w=720&width=720&quality=70&auto=webp" }
 *   parseListing('<title>Hotel</title><meta property="og:title" content="★★★★ Rin Bay View, Haad Rin, Thailand"><meta property="og:image" content="//cf.bstatic.com/x.jpg">',
 *                "https://www.booking.com/hotel/th/rin-bay-view.html")
 *     → { name: "Rin Bay View", area: "Haad Rin", photoUrl: "https://cf.bstatic.com/x.jpg" }
 *   parseListing(<fixtures/booking-challenge.html>, "https://www.booking.com/hotel/th/x.html") → null
 *   Airbnb's home page, where a removed room's address leads → null
 */
export function parseListing(html, url) {
  const page = readHead(html);
  const photoUrl = absolutePhoto(page.meta["og:image"], url);
  const host = new URL(url).hostname;
  const listing = /airbnb|abnb/.test(host) ? airbnbListing(page, html, url) : bookingListing(page);
  if (!listing?.name) return null;
  return withoutEmpty({ ...listing, photoUrl });
}

/**
 * Reads a post from an Instagram or TikTok page, so a saved link shows more
 * than its address.
 *
 * Inputs: html and url, as for parseListing.
 *
 * Output: { title, photoUrl? } when the page says what the post is. The title
 *   is the post's caption or the site's preview title, cut to 200 characters.
 *   null when the page says nothing, as Instagram's login wall does; the
 *   caller treats that as unreadable.
 *
 * Examples (saved pages in fixtures/):
 *   parsePost(<fixtures/tiktok-video.html>, "https://www.tiktok.com/@x/video/7391831906586807598")
 *     → { title: "🎉 Full Moon Party in Thailand: What You Need to Know 🌕",
 *         photoUrl: "https://p19-common-sign.tiktokcdn-us.com/tos-useast5-p-0068-tx/6a2c3f515bef41f9891c690ab946f3f7_1721045007~tplv-tiktokx-origin.image?x-expires=1795662000" }
 *   parsePost(<fixtures/instagram-login.html>, "https://www.instagram.com/savayabali/") → null
 *   parsePost('<meta content="Savaya on Instagram: &quot;Sunset&quot;" property="og:title"><meta property="og:image" content="http://cdn.example/p.jpg">',
 *             "https://www.instagram.com/p/abc/")
 *     → { title: 'Savaya on Instagram: "Sunset"', photoUrl: "https://cdn.example/p.jpg" }
 */
export function parsePost(html, url) {
  const page = readHead(html);
  const tiktok = tiktokItem(html);
  const title = [page.meta["og:title"], page.meta["og:description"], tiktok.desc, page.meta["twitter:title"], page.title]
    .map(clean)
    .find((t) => t && !isSiteName(t));
  if (!title) return null;
  const photo = page.meta["og:image"] || page.meta["twitter:image"] || tiktok.cover;
  return withoutEmpty({ title: cut(title), photoUrl: absolutePhoto(photo, url) });
}

/**
 * The embed page of an Instagram post, the one page of a post that
 * Instagram serves without a login: where the card's account and caption
 * are read from.
 *
 * Inputs: address, a post's or reel's address as a friend pasted it.
 * Output: "https://www.instagram.com/p/<code>/embed/captioned/" (or
 *   /reel/), or null for a profile, a story, a share link or another site.
 * Examples (tests in parse.test.mjs):
 *   instagramEmbed("https://www.instagram.com/someone/reel/C6HpUPegvtc/?igsh=x") → "https://www.instagram.com/reel/C6HpUPegvtc/embed/captioned/"
 *   instagramEmbed("https://www.instagram.com/p/DgKzBNcolB7/") → "https://www.instagram.com/p/DgKzBNcolB7/embed/captioned/"
 *   instagramEmbed("https://www.instagram.com/savayabali/") → null
 */
export function instagramEmbed(address) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (!/^(?:(?:www|m)\.)?instagram\.com$/.test(url.hostname)) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  const at = parts.findIndex((part, index) => index <= 1 && /^(p|reels?|tv)$/.test(part));
  const code = at >= 0 ? parts[at + 1] : undefined;
  if (!code || !/^[A-Za-z0-9_-]{5,40}$/.test(code)) return null;
  return `https://www.instagram.com/${parts[at] === "p" ? "p" : "reel"}/${code}/embed/captioned/`;
}

/**
 * Reads what Instagram's own chat shows around a shared post: the account,
 * its picture and the caption's start. The Feed draws them around the
 * post's picture or video (design exception 42).
 *
 * Inputs: html, a post's embed page (instagramEmbed's address).
 *
 * Output: { name, kind, verified?, also?, avatarUrl?, alsoAvatarUrl?,
 *   caption? }, or null when the page names no account (a removed or
 *   private post, a login page). name is the account that posted; verified
 *   is true when Instagram marks that account as verified; also is the
 *   first account it posted with ("keinemusik and adamport"), and
 *   alsoAvatarUrl its picture; kind is "video", "album" (several pictures)
 *   or "image"; the pictures are https and at most 1,200 characters;
 *   caption is plain text cut to 200 characters.
 *
 * Examples (tests in parse.test.mjs, on a page of Instagram's shape):
 *   a photo by clubnight (verified) with dj.one, caption "First show of 2027<br />Rio" → { name: "clubnight", verified: true, also: "dj.one", kind: "image", avatarUrl: "https://cdn.example/a.jpg?x=1&y=2", alsoAvatarUrl: "https://cdn.example/b.jpg", caption: "First show of 2027 Rio" }
 *   a reel with no caption text → { name: "someone", kind: "video" }
 *   Instagram's login page → null
 */
export function parseInstagramCard(html) {
  const from = html.indexOf('class="Header"');
  const header = from < 0 ? "" : html.slice(from, endOf(html, 'class="HeaderCta"', from));
  const names = [...header.matchAll(/class="UsernameText[^"]*">([^<]{1,60})</g)].map((found) => found[1].trim()).filter((name) => /^[A-Za-z0-9._]{1,30}$/.test(name));
  const captionAt = html.indexOf('class="CaptionUsername"');
  const captionName = captionAt < 0 ? undefined : html.slice(captionAt, captionAt + 1500).match(/>([A-Za-z0-9._]{1,30})<\/a>/)?.[1];
  const name = captionName ?? names[0];
  if (!name) return null;
  const type = html.match(/data-media-type="(Graph[A-Za-z]{1,20})"/)?.[1];
  const kind = type === "GraphVideo" ? "video" : type === "GraphSidecar" ? "album" : "image";
  const pictureOf = (account) => header.match(new RegExp(`href="https://www\\.instagram\\.com/${account.replace(/\./g, "\\.")}/[^"]*"[^>]*>\\s*<img[^>]*\\ssrc="([^"]+)"`))?.[1];
  const avatarUrl = httpsAddress(pictureOf(name) ?? header.match(/<img[^>]*\ssrc="([^"]+)"/)?.[1]);
  const also = names.find((other) => other !== name);
  const alsoAvatarUrl = also ? httpsAddress(pictureOf(also)) : undefined;
  // The hover card names each account once, with Instagram's verified mark after a verified one.
  const verified = new RegExp(`class="Username">${name.replace(/\./g, "\\.")}</span>\\s*<i class="[^"]*VerifiedSprite`).test(html) || undefined;
  let caption;
  if (captionAt >= 0) {
    const start = html.indexOf("</a>", captionAt);
    const raw = html.slice(start + 4, Math.min(endOf(html, "<div", start), endOf(html, "</div>", start)));
    caption = cut(clean(raw.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "")) ?? "") || undefined;
  }
  return withoutEmpty({ name, verified, also, kind, avatarUrl, alsoAvatarUrl, caption });
}

// Where a marker next appears after a point, or the end of the text.
function endOf(text, marker, from) {
  const at = text.indexOf(marker, from);
  return at < 0 ? text.length : at;
}

// An address from a page as the app may load it: entities decoded, https, at most 1,200 characters.
function httpsAddress(raw) {
  if (!raw) return undefined;
  try {
    const url = new URL(decodeEntities(raw.trim()));
    const text = url.toString();
    return url.protocol === "https:" && text.length <= 1200 ? text : undefined;
  } catch {
    return undefined;
  }
}

// Airbnb's page title is "<name> in <area>, <region>, <country> - Airbnb",
// sometimes "<name> - Houses for Rent in <area>, …", and its og:title is
// "<type> in <area> · ★4.97 · 1 bedroom · …". The area from og:title tells
// where the name ends, even when the name itself holds " in ".
function airbnbListing(page, html, url) {
  // A removed room's address leads to the home or a search page, which is not a listing.
  if (page.meta["og:type"] !== "airbedandbreakfast:listing" && !/^\/rooms\//.test(new URL(url).pathname)) return null;
  const area = clean(page.meta["og:title"]?.match(/\bin ([^·]+?)\s*·/)?.[1]);
  let name = clean(page.title?.replace(/\s+-\s+Airbnb\s*$/i, ""));
  if (name && area) {
    const end = name.lastIndexOf(` in ${area}`);
    if (end > 0) name = name.slice(0, end).replace(/\s+-\s+[\w ]+ for Rent$/i, "");
  }
  if (!name || isSiteName(name)) name = clean(page.meta["og:description"]);
  const sleeps = Number(html.match(/"personCapacity":(\d{1,2})\b/)?.[1]) || undefined;
  const data = listingData(html);
  return { name: cut(name), area, sleeps, ...airbnbFacts(page.meta["og:title"], data), photos: airbnbPhotos(page.meta["og:image"], data, url) };
}

// The facts of Airbnb's og:title, "Home in Kuta · ★4.88 · 4 bedrooms · 4
// beds · 3 baths", each part read only in the shape Airbnb writes it
// ("Studio" or "Half-bath" give nothing), and the rating and the number of
// reviews of the page's schema.org data, which Airbnb publishes for search
// engines. The data's rating wins over the title's rounded one. "★New" is a
// listing too new for a rating: isNew, and no rating even if the data has one.
function airbnbFacts(ogTitle, data) {
  const facts = {};
  for (const part of (ogTitle ?? "").split("·").map((text) => text.trim())) {
    let found;
    if ((found = part.match(/^(\d{1,2}) bedrooms?$/i))) facts.bedrooms = Number(found[1]);
    else if ((found = part.match(/^(\d{1,3}) beds?$/i))) facts.beds = Number(found[1]);
    else if ((found = part.match(/^(\d{1,2}(?:\.5)?) (?:private |shared )?(?:baths?|bathrooms?)$/i))) facts.baths = Number(found[1]);
    else if ((found = part.match(/^★\s?(\d(?:\.\d{1,2})?)$/))) facts.rating = Number(found[1]);
    else if (/^★?\s?New$/i.test(part)) facts.isNew = true;
  }
  const rating = Number(data?.aggregateRating?.ratingValue);
  const count = Number(data?.aggregateRating?.ratingCount);
  if (data?.aggregateRating?.ratingValue !== undefined && rating >= 0 && rating <= 5) facts.rating = Math.round(rating * 100) / 100;
  if (data?.aggregateRating?.ratingCount !== undefined && Number.isInteger(count) && count >= 0) facts.reviewCount = count;
  if (facts.rating !== undefined && !(facts.rating >= 0 && facts.rating <= 5)) delete facts.rating;
  if (facts.isNew) delete facts.rating;
  return facts;
}

const MAX_PHOTOS = 6;
// The size Airbnb's own og:image asks for, so every photo loads as the first does.
const PHOTO_SIZE = "im_w=720&width=720&quality=70&auto=webp";

// The room's own pictures in page order, og:image first, then the
// schema.org data's list: a0.muscache.com over https, in the room's
// Hosting-<id> folder (a host's face or another room's picture is not one),
// once each, sized as og:image, at most six and 500 characters each.
// Undefined for fewer than two: photoUrl already holds one.
function airbnbPhotos(ogImage, data, pageUrl) {
  const room = new URL(pageUrl).pathname.match(/^\/rooms\/(?:plus\/)?(\d{1,25})/)?.[1];
  if (!room) return undefined;
  const listed = Array.isArray(data?.image) ? data.image : [];
  const photos = new Map();
  for (const raw of [ogImage, ...listed]) {
    if (typeof raw !== "string" || photos.size === MAX_PHOTOS) continue;
    let url;
    try {
      url = new URL(decodeEntities(raw.trim()));
    } catch {
      continue;
    }
    if (url.protocol !== "https:" || url.hostname !== "a0.muscache.com" || !url.pathname.includes(`/Hosting-${room}/`) || photos.has(url.pathname)) continue;
    const sized = `https://a0.muscache.com${url.pathname}?${PHOTO_SIZE}`;
    if (sized.length <= 500) photos.set(url.pathname, sized);
  }
  return photos.size >= 2 ? [...photos.values()] : undefined;
}

// The page's schema.org record of the listing (a VacationRental, else the
// Product record Airbnb also publishes), or null. A block that is not JSON
// is skipped.
function listingData(html) {
  const records = [];
  for (const [, text] of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const value = JSON.parse(text);
      records.push(...(Array.isArray(value) ? value : value?.["@graph"] ?? [value]));
    } catch {
      // Not JSON: nothing to read in it.
    }
  }
  return records.find((record) => record?.["@type"] === "VacationRental") ?? records.find((record) => record?.["@type"] === "Product") ?? null;
}

// Booking.com's og:title is "★★★★ <name>, <area>, <country>", sometimes
// without the stars or the area.
function bookingListing(page) {
  const text = clean(page.meta["og:title"] || page.title)
    ?.replace(/^[★☆*\s]+/, "")
    .replace(/\s+[-–|]\s+(Updated|Booking\.com).*$/i, "");
  if (!text || isSiteName(text)) return null;
  const parts = text.split(",").map((p) => p.trim()).filter(Boolean);
  return { name: cut(parts[0]), area: parts.length >= 3 ? parts[1] : undefined };
}

// TikTok sends no preview tags to a plain request, but the page carries the
// video's record as JSON: its caption ("desc") and its cover picture.
function tiktokItem(html) {
  const at = html.search(/"itemStruct":\{"id":"\d+","desc":"/);
  if (at < 0) return {};
  const rest = html.slice(at);
  return {
    desc: jsonString(rest.match(/"desc":"((?:[^"\\]|\\.)*)"/)?.[1]),
    cover: jsonString(rest.match(/"cover":"((?:[^"\\]|\\.)*)"/)?.[1]),
  };
}

// The page's <title> and its <meta> tags by property or name, with HTML
// entities decoded. Attribute order and quote style vary by site.
function readHead(html) {
  const meta = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs = {};
    for (const [, key, , dq, sq] of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
      attrs[key.toLowerCase()] = dq ?? sq;
    }
    const key = (attrs.property || attrs.name)?.toLowerCase();
    if (key && attrs.content !== undefined && !(key in meta)) meta[key] = decodeEntities(attrs.content);
  }
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  return { meta, title: title === undefined ? undefined : decodeEntities(title) };
}

// Titles that name only the site, served instead of the real page.
function isSiteName(text) {
  return /^(airbnb|booking\.com|instagram|login\s*•\s*instagram|tiktok( - make your day)?|just a moment\.*)$/i.test(text);
}

// An absolute https address for a photo, or undefined. A relative address
// resolves against the page; an http address is asked for over https.
function absolutePhoto(address, pageUrl) {
  if (!address) return undefined;
  try {
    const url = new URL(address.trim(), pageUrl);
    if (url.protocol === "http:") url.protocol = "https:";
    if (url.protocol !== "https:") return undefined;
    const text = url.toString();
    return text.length <= 2048 ? text : undefined;
  } catch {
    return undefined;
  }
}

function jsonString(raw) {
  if (raw === undefined) return undefined;
  try {
    return JSON.parse(`"${raw}"`);
  } catch {
    return undefined;
  }
}

// Shared with events.mjs, which reads names out of the same kind of page.
export function decodeEntities(text) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
    if (code[0] !== "#") return named[code.toLowerCase()] ?? whole;
    const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
  });
}

export function clean(text) {
  const t = text?.replace(/\s+/g, " ").trim();
  return t || undefined;
}

function cut(text) {
  if (!text || text.length <= MAX_TEXT) return text;
  return text.slice(0, MAX_TEXT - 1).replace(/\s+\S*$/, "") + "…";
}

function withoutEmpty(record) {
  return Object.fromEntries(Object.entries(record).filter(([, v]) => v !== undefined && v !== ""));
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// The calendar day a text names: "2027-02-13T22:00", "Feb 13, 2027",
// "february-13-2027", "February 22nd 2027" or "13 February 2027" all give
// "2027-02-13". null for no day, or a day that does not exist (30
// February). Shared with events.mjs and event-lists.mjs.
export function dayOf(text) {
  let year, month, day;
  const iso = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  const monthFirst = text.match(/\b([a-z]{3})[a-z]*\.?[\s,-]+(\d{1,2})(?:st|nd|rd|th)?[\s,-]+(\d{4})\b/i);
  const dayFirst = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3})[a-z]*\.?[\s,-]+(\d{4})\b/i);
  if (iso) [, year, month, day] = iso.map(Number);
  else if (monthFirst) [year, month, day] = [Number(monthFirst[3]), MONTHS.indexOf(monthFirst[1].toLowerCase()) + 1, Number(monthFirst[2])];
  else if (dayFirst) [year, month, day] = [Number(dayFirst[3]), MONTHS.indexOf(dayFirst[2].toLowerCase()) + 1, Number(dayFirst[1])];
  else return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (month < 1 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

/**
 * The time of day a club writes for a night, as a show's startTime or
 * endTime: "HH:MM" on the 24-hour clock, read from the local clock as the
 * club wrote it, never converted (a club's "22:00" is shown as 22:00). An
 * ISO time marked Z or +00:00 is not the venue's own clock (no club the
 * check reads sits at UTC), so it gives none. Shared with events.mjs and
 * event-lists.mjs through eventTimes.
 *
 * Inputs: text, an ISO date and time ("2027-02-07T22:30:00+07:00"), or a
 * text with a clock in it ("11/27/2026 10:00 pm", "21:00").
 * Output: "HH:MM", or undefined for no time or a time that does not exist.
 * Examples (each is a test in events.test.mjs):
 *   clockOf("2027-02-07T22:30:00+07:00") → "22:30"
 *   clockOf("11/27/2026 10:00 pm")       → "22:00"
 *   clockOf("12:00 am")                  → "00:00"
 *   clockOf("2027-02-07T12:00:00Z")      → undefined   (UTC, not the venue's clock)
 *   clockOf("2026-11-25")                → undefined
 */
export function clockOf(text) {
  if (typeof text !== "string") return undefined;
  const iso = text.match(/\d{4}-\d{2}-\d{2}[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?/i);
  if (iso) return iso[3] && /^(?:Z|[+-]00:?00)$/i.test(iso[3]) ? undefined : hhmm(Number(iso[1]), Number(iso[2]));
  const twelve = text.match(/\b(\d{1,2}):(\d{2})\s*([ap])\.?\s?m\b\.?/i);
  if (twelve) {
    const hour = Number(twelve[1]);
    if (hour < 1 || hour > 12) return undefined;
    return hhmm((hour % 12) + (twelve[3].toLowerCase() === "p" ? 12 : 0), Number(twelve[2]));
  }
  const plain = text.match(/(?:^|[^\d:])(\d{1,2}):(\d{2})(?!\d)/);
  return plain ? hhmm(Number(plain[1]), Number(plain[2])) : undefined;
}

function hhmm(hour, minute) {
  if (!(hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59)) return undefined;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/**
 * A night's start and end times as the check hands them to the app, from
 * the club's start and end. A club's placeholder for "no time given" gives
 * none: a start at exactly 00:00 with no end, 00:00 to 23:59 (a whole
 * day), or an end equal to the start. An end on the next day is normal
 * (22:00 to 04:00) and is kept; an end that, by its date, falls more than
 * a day after the start (a festival over three days) is dropped, so the
 * line never reads "12 pm - 11 pm" for a weekend. An end without a start
 * is dropped too.
 *
 * Inputs: start, end, as clockOf reads them; either may be absent. When
 * both carry a date, the dates decide the next-day rule. An end that reads
 * before the start, on plain clocks or under the same date, means the next
 * morning (clubs often write the night's date on both).
 * Output: {}, { startTime }, or { startTime, endTime }.
 * Examples (each is a test in events.test.mjs):
 *   eventTimes("2026-11-27T21:00:00+07:00", "2026-11-28T04:00:00+07:00") → { startTime: "21:00", endTime: "04:00" }
 *   eventTimes("2026-11-24T00:00:00+07:00", "2026-11-24T23:59:59+07:00") → {}   (CLUB SEEN's whole-day placeholder)
 *   eventTimes("2027-02-07T12:00:00+07:00", "2027-02-07T12:00:00+07:00") → {}   (start equals end)
 *   eventTimes("2027-02-05T12:00:00+07:00", "2027-02-07T23:00:00+07:00") → { startTime: "12:00" }   (a three-day festival)
 *   eventTimes("10:00 pm")                                               → { startTime: "22:00" }
 */
export function eventTimes(start, end) {
  const startTime = clockOf(start);
  if (!startTime) return {};
  let endTime = clockOf(end);
  if (startTime === "00:00" && (!endTime || endTime === "23:59")) return {};
  const from = dayOf(String(start));
  const to = endTime ? dayOf(String(end)) : null;
  const days = from && to ? (Date.parse(to) - Date.parse(from)) / 86_400_000 : 0;
  if (endTime === startTime && days === 0) return {};
  // Same day, or the next morning; anything longer is not one night.
  if (endTime && !(days === 0 || (days === 1 && endTime < startTime))) endTime = undefined;
  return endTime ? { startTime, endTime } : { startTime };
}

/**
 * An event's picture as the events check hands it to the app (a show's
 * photoUrl): from schema.org's image (an address, a list of them, or an
 * ImageObject with url), a feed's field, an <img> src or og:image. A
 * relative address resolves against the club's page; the result must be
 * https and at most 500 characters, or there is none. The image itself is
 * never fetched. Shared with events.mjs and event-lists.mjs.
 *
 * Inputs: value — what the page gives; pageUrl — the page it came from.
 * Output: the https address, or undefined.
 * Examples (each is a test in events.test.mjs):
 *   eventImage(["https://cdn.example/a.png"], page)            → "https://cdn.example/a.png"
 *   eventImage({ "@type": "ImageObject", url: "/b.jpg" }, "https://club.example/events") → "https://club.example/b.jpg"
 *   eventImage("http://cdn.example/c.jpg", page)               → undefined (not https)
 */
export function eventImage(value, pageUrl) {
  const first = Array.isArray(value) ? value[0] : value;
  const raw = typeof first === "string" ? first : typeof first?.url === "string" ? first.url : typeof first?.contentUrl === "string" ? first.contentUrl : undefined;
  if (!raw?.trim()) return undefined;
  try {
    const url = new URL(decodeEntities(raw.trim()), pageUrl);
    const text = url.toString();
    return url.protocol === "https:" && text.length <= 500 ? text : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The og:image of a page, as an event's picture (eventImage's rules): the
 * picture a club's one-night page gives when its event data has none.
 *
 * Inputs: html, pageUrl.
 * Output: the https address, or undefined.
 * Examples (checked through events.test.mjs): a night's page with og:image "https://cdn.example/n.jpg" → that address
 */
export function ogImage(html, pageUrl) {
  return eventImage(readHead(html).meta["og:image"], pageUrl);
}
