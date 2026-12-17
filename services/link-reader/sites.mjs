// The sites a pasted link may point to. This file is the only place that
// knows them: the handler asks it about the pasted address and about every
// redirect. The events check opens its own list (event-sources.mjs). It
// does not fetch anything.

const SITES = [
  // Airbnb on airbnb.com, a country domain (airbnb.co.uk, airbnb.com.au,
  // airbnb.de) or its share-link domain abnb.me.
  { site: "airbnb", kind: "listing", host: /^(?:(?:www|m)\.)?airbnb\.(?:com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2})$|^abnb\.me$/ },
  { site: "booking", kind: "listing", host: /^(?:(?:www|m)\.)?booking\.com$/ },
  { site: "instagram", kind: "post", host: /^(?:(?:www|m)\.)?instagram\.com$/ },
  // vm. and vt. are the short links a phone's Share button gives.
  { site: "tiktok", kind: "post", host: /^(?:(?:www|m|vm|vt)\.)?tiktok\.com$/ },
  // Spotify's short link (spotify.link) sends a phone to spotify.app.link, which sends it to open.spotify.com
  // (design exception 76). Only resolved, never read.
  { site: "spotify", kind: "music", host: /^(?:open\.spotify\.com|spotify\.(?:app\.)?link)$/ },
];

// The hosts whose redirect may land on another short link of the same site, to be asked again.
const RELAY_HOSTS = /^spotify\.(?:app\.)?link$/;

/**
 * Says which allowed site an address belongs to, so the reader opens nothing
 * else.
 *
 * Inputs: address, the text a friend pasted or a redirect's target, already
 *   resolved to an absolute address.
 *
 * Output: { site, kind } when the address is https on an allowed host, where
 *   site is "airbnb", "booking", "instagram", "tiktok" or "spotify" and kind
 *   is "listing" (a place to stay), "post" (a social post) or "music" (only
 *   resolved). null for anything else: not an address, not https, a host off
 *   the list, or a user name or port in the address.
 *
 * Examples:
 *   siteOf("https://www.airbnb.com/rooms/1041153373514809459")
 *     → { site: "airbnb", kind: "listing" }
 *   siteOf("https://vm.tiktok.com/ZMabc123/") → { site: "tiktok", kind: "post" }
 *   siteOf("https://vt.tiktok.com/ZS9bVfWa6/") → { site: "tiktok", kind: "post" }
 *   siteOf("https://spotify.link/zLIDHxA0bKb") → { site: "spotify", kind: "music" }
 *   siteOf("http://www.booking.com/hotel/th/x.html") → null   (not https)
 *   siteOf("https://www.airbnb.com.evil.example/rooms/1") → null
 *   siteOf("https://www.booking.com@evil.example/") → null   (host is evil.example)
 */
export function siteOf(address) {
  const url = plainHttps(address);
  const found = url && SITES.find((s) => s.host.test(url.hostname));
  return found ? { site: found.site, kind: found.kind } : null;
}

/**
 * Whether a redirect's target is itself a short link to ask again: Spotify's
 * spotify.link answers a phone with spotify.app.link, and only that answers
 * with the track (checked 16 Dec 2026).
 *
 * Inputs: address, a redirect's target.
 * Output: true for an https spotify.link or spotify.app.link address.
 * Examples (tests in parse.test.mjs):
 *   isRelay("https://spotify.app.link/zLIDHxA0bKb?_p=c6") → true
 *   isRelay("https://open.spotify.com/playlist/7JmS9HKd8g6jNDqFnb1eMe") → false
 */
export function isRelay(address) {
  const url = plainHttps(address);
  return !!url && RELAY_HOSTS.test(url.hostname);
}

/**
 * The address the reader opens for a pasted listing link or a redirect's
 * target. An Airbnb room opens as its main page, /rooms/<id>, with no query
 * and no sub-page: Airbnb's robots.txt shuts /rooms/*?viralityEntryPoint
 * (its share links) and the room's /photos, /reviews, /location and
 * /description pages, and the reader needs none of the dates or guests.
 *
 * Inputs: address, an address siteOf has allowed.
 * Output: the address to open; any other link, as given.
 * Examples (tests in parse.test.mjs):
 *   pageToOpen("https://www.airbnb.com/rooms/1644721404154005153?unique_share_id=x&viralityEntryPoint=1&s=76") → "https://www.airbnb.com/rooms/1644721404154005153"
 *   pageToOpen("https://www.airbnb.co.uk/rooms/12/reviews?x=1") → "https://www.airbnb.co.uk/rooms/12"
 *   pageToOpen("https://www.booking.com/hotel/th/x.html?checkin=2027-02-15") → the same address
 */
export function pageToOpen(address) {
  const url = plainHttps(address);
  const room = url && /^(?:(?:www|m)\.)?airbnb\./.test(url.hostname) ? url.pathname.match(/^\/rooms\/(?:plus\/)?\d{1,25}(?=\/|$)/)?.[0] : undefined;
  return room ? `https://${url.hostname}${room}` : address;
}

/**
 * Reads an address the reader might open: https, on the default port, with
 * no user name. The pasted-link sites above and the event sources
 * (event-sources.mjs) both pass through it.
 *
 * Inputs: address, any text.
 * Output: the parsed URL, or null for anything else.
 * Examples (checked through siteOf's tests):
 *   plainHttps("https://www.savaya.com/event-calendar") → URL { hostname: "www.savaya.com", … }
 *   plainHttps("https://www.booking.com@evil.example/") → null
 */
export function plainHttps(address) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  return url.protocol === "https:" && !url.username && !url.password && !url.port ? url : null;
}
