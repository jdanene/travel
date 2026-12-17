// The header examples of parseListing, parsePost and siteOf, and the redirect
// rule of the handler (plan, Trip 8, edge cases 1 and 2). No network: the
// pages are saved in fixtures/, and the redirect test replaces fetch.
// Run: node --test services/link-reader/parse.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { instagramEmbed, parseInstagramCard, parseListing, parsePost } from "./parse.mjs";
import { isRelay, pageToOpen, siteOf } from "./sites.mjs";
import { handler } from "./handler.mjs";

const page = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

test("parseListing reads a saved Airbnb listing", () => {
  assert.deepEqual(parseListing(page("airbnb-listing.html"), "https://www.airbnb.com/rooms/1041153373514809459"), {
    name: "Las Palmas Uluwatu",
    area: "South Kuta",
    sleeps: 2,
    bedrooms: 1,
    beds: 1,
    baths: 1,
    rating: 4.97,
    photoUrl:
      "https://a0.muscache.com/im/pictures/hosting/Hosting-1041153373514809459/original/49848837-19bf-461b-a986-d31aa73f021a.jpeg?im_w=720&width=720&quality=70&auto=webp",
  });
});

// The listing the owner pasted on 1 Dec 2026, fetched once through fetchPage and trimmed (fixtures/airbnb-listing-kuta.html).
const KUTA = "https://a0.muscache.com/im/pictures/hosting/Hosting-1644721404154005153/original/";
const SIZE = "?im_w=720&width=720&quality=70&auto=webp";

test("parseListing reads an Airbnb listing's rooms, rating, reviews and first six photos in page order", () => {
  assert.deepEqual(parseListing(page("airbnb-listing-kuta.html"), "https://www.airbnb.com/rooms/1644721404154005153"), {
    name: "Luxury 4BR Tropical Oasis Huge Pool walk to Beach",
    area: "Kuta",
    sleeps: 8,
    bedrooms: 4,
    beds: 4,
    baths: 3,
    rating: 4.88,
    reviewCount: 26,
    photoUrl: `${KUTA}b1a23aab-1396-4958-8647-92ffe71c4e8a.jpeg${SIZE}`,
    photos: ["b1a23aab-1396-4958-8647-92ffe71c4e8a", "a9e39746-513f-4219-bf4e-5a8754e8484a", "a4b1faa7-b3a2-424a-acaa-0b94176eef07", "da7fe804-dc2a-46b7-a182-6a17b840ae7f", "84ebe34c-382c-4d90-8f12-f74e39c291cb", "66c4ce1e-16ea-42f7-bbf4-59c1021efbf2"].map(
      (id) => `${KUTA}${id}.jpeg${SIZE}`,
    ),
  });
});

test("parseListing says New for an unrated listing, and leaves out what it cannot read", () => {
  const html =
    '<title>Garden studio in Canggu, Bali, Indonesia - Airbnb</title><meta property="og:title" content="Guesthouse in Canggu · ★New · Studio · 1 bed · 1.5 shared baths">' +
    '<meta property="og:image" content="https://a0.muscache.com/im/pictures/hosting/Hosting-7/original/a.jpeg?im_w=720">' +
    '<script type="application/ld+json">{"@type":"VacationRental","image":["https://a0.muscache.com/im/pictures/hosting/Hosting-7/original/a.jpeg","http://a0.muscache.com/im/pictures/hosting/Hosting-7/original/b.jpeg",' +
    '"https://evil.example/im/pictures/hosting/Hosting-7/original/c.jpeg","https://a0.muscache.com/im/pictures/user/User-1/original/host.jpeg","https://a0.muscache.com/im/pictures/hosting/Hosting-8/original/d.jpeg"]}</script>';
  assert.deepEqual(parseListing(html, "https://www.airbnb.com/rooms/7"), {
    name: "Garden studio",
    area: "Canggu",
    beds: 1,
    baths: 1.5,
    isNew: true,
    photoUrl: "https://a0.muscache.com/im/pictures/hosting/Hosting-7/original/a.jpeg?im_w=720",
  });
});

test("parseListing finds no listing on the page a removed Airbnb room leads to", () => {
  const home = '<title>Airbnb | Vacation rentals, cabins, beach houses, &amp; more</title><meta property="og:type" content="website"><meta property="og:title" content="Airbnb | Vacation rentals, cabins, beach houses, &amp; more">';
  assert.equal(parseListing(home, "https://www.airbnb.com/"), null);
});

test("parseListing reads Booking.com's title shape and makes a protocol-relative photo https", () => {
  const html =
    '<title>Hotel</title><meta property="og:title" content="★★★★ Rin Bay View, Haad Rin, Thailand"><meta property="og:image" content="//cf.bstatic.com/x.jpg">';
  assert.deepEqual(parseListing(html, "https://www.booking.com/hotel/th/rin-bay-view.html"), {
    name: "Rin Bay View",
    area: "Haad Rin",
    photoUrl: "https://cf.bstatic.com/x.jpg",
  });
});

test("parseListing finds nothing on Booking.com's saved challenge page", () => {
  assert.equal(parseListing(page("booking-challenge.html"), "https://www.booking.com/hotel/th/x.html"), null);
});

test("parsePost reads a saved TikTok video from the page's JSON", () => {
  assert.deepEqual(parsePost(page("tiktok-video.html"), "https://www.tiktok.com/@x/video/7391831906586807598"), {
    title: "🎉 Full Moon Party in Thailand: What You Need to Know 🌕",
    photoUrl:
      "https://p19-common-sign.tiktokcdn-us.com/tos-useast5-p-0068-tx/6a2c3f515bef41f9891c690ab946f3f7_1721045007~tplv-tiktokx-origin.image?x-expires=1795662000",
  });
});

test("parsePost finds nothing on Instagram's saved login wall", () => {
  assert.equal(parsePost(page("instagram-login.html"), "https://www.instagram.com/savayabali/"), null);
});

test("parsePost decodes entities and asks for an http photo over https", () => {
  const html =
    '<meta content="Savaya on Instagram: &quot;Sunset&quot;" property="og:title"><meta property="og:image" content="http://cdn.example/p.jpg">';
  assert.deepEqual(parsePost(html, "https://www.instagram.com/p/abc/"), {
    title: 'Savaya on Instagram: "Sunset"',
    photoUrl: "https://cdn.example/p.jpg",
  });
});

test("siteOf allows the four sites over https only (edge case 1)", () => {
  assert.deepEqual(siteOf("https://www.airbnb.com/rooms/1041153373514809459"), { site: "airbnb", kind: "listing" });
  assert.deepEqual(siteOf("https://vm.tiktok.com/ZMabc123/"), { site: "tiktok", kind: "post" });
  assert.equal(siteOf("http://www.booking.com/hotel/th/x.html"), null);
  assert.equal(siteOf("https://www.airbnb.com.evil.example/rooms/1"), null);
  assert.equal(siteOf("https://www.booking.com@evil.example/"), null);
});

test("the handler refuses a redirect off the site and a fourth redirect (edge case 2)", async (t) => {
  const hops = [];
  const redirectTo = (location) => new Response(null, { status: 302, headers: { location } });
  t.mock.method(globalThis, "fetch", async (url) => {
    hops.push(url);
    if (url.includes("off")) return redirectTo("https://evil.example/");
    return redirectTo(`https://www.airbnb.com/rooms/${hops.length}`);
  });
  const ask = async (url) => JSON.parse((await handler({ queryStringParameters: { url } })).body);

  assert.deepEqual(await ask("https://www.airbnb.com/rooms/off"), { ok: false, reason: "not_allowed" });
  assert.deepEqual(hops, ["https://www.airbnb.com/rooms/off"]);

  hops.length = 0;
  assert.deepEqual(await ask("https://www.airbnb.com/rooms/0"), { ok: false, reason: "not_allowed" });
  assert.equal(hops.length, 4);
});

test("pageToOpen drops an Airbnb room's share and tracking parameters and its sub-pages; other links stay as pasted", () => {
  const pasted = "https://www.airbnb.com/rooms/1644721404154005153?unique_share_id=x&viralityEntryPoint=1&s=76&check_in=2027-02-15&check_out=2027-02-22&guests=5&adults=5";
  assert.equal(pageToOpen(pasted), "https://www.airbnb.com/rooms/1644721404154005153");
  assert.equal(pageToOpen("https://www.airbnb.co.uk/rooms/12/reviews?x=1"), "https://www.airbnb.co.uk/rooms/12");
  assert.equal(pageToOpen("https://abnb.me/abc123"), "https://abnb.me/abc123");
  assert.equal(pageToOpen("https://www.booking.com/hotel/th/x.html?checkin=2027-02-15"), "https://www.booking.com/hotel/th/x.html?checkin=2027-02-15");
});

test("the handler opens an Airbnb room without its tracking parameters, after a share link's redirect too", async (t) => {
  const opened = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    opened.push(url);
    if (url.startsWith("https://abnb.me/")) return new Response(null, { status: 302, headers: { location: "https://www.airbnb.com/rooms/1644721404154005153?viralityEntryPoint=1&s=76" } });
    return new Response(page("airbnb-listing-kuta.html"), { status: 200 });
  });
  const ask = async (url) => JSON.parse((await handler({ queryStringParameters: { url } })).body);

  const pasted = "https://www.airbnb.com/rooms/1644721404154005153?unique_share_id=x&viralityEntryPoint=1&s=76&check_in=2027-02-15";
  assert.equal((await ask(pasted)).rating, 4.88);
  assert.equal((await ask("https://abnb.me/abc123")).reviewCount, 26);
  assert.deepEqual(opened, ["https://www.airbnb.com/rooms/1644721404154005153", "https://abnb.me/abc123", "https://www.airbnb.com/rooms/1644721404154005153"]);
});

test("resolve answers a short link's target on the same site, with no page read", async (t) => {
  // Recorded 25 Nov 2026: what the short links answered a phone's browser.
  const recorded = {
    "https://vt.tiktok.com/ZS9bVfWa6/": "https://www.tiktok.com/@/video/7620909821147073813?_r=1",
    "https://www.instagram.com/share/reel/BBumGiQdP6/": "/reel/C6HpUPegvtc/?igsh=x",
    "https://vm.tiktok.com/off/": "https://evil.example/",
  };
  t.mock.method(globalThis, "fetch", async (url) =>
    recorded[url] ? new Response(null, { status: 302, headers: { location: recorded[url] } }) : new Response("<html>", { status: 200 }),
  );
  const ask = async (resolve) => JSON.parse((await handler({ queryStringParameters: { resolve } })).body);

  assert.deepEqual(await ask("https://vt.tiktok.com/ZS9bVfWa6/"), { ok: true, url: "https://www.tiktok.com/@/video/7620909821147073813?_r=1" });
  assert.deepEqual(await ask("https://www.instagram.com/share/reel/BBumGiQdP6/"), { ok: true, url: "https://www.instagram.com/reel/C6HpUPegvtc/?igsh=x" });
  assert.deepEqual(await ask("https://vm.tiktok.com/off/"), { ok: false, reason: "not_allowed" });
  assert.deepEqual(await ask("https://www.instagram.com/share/gone/"), { ok: false, reason: "unreadable" });
  assert.deepEqual(await ask("https://www.airbnb.com/rooms/1"), { ok: false, reason: "not_allowed" });
});

test("resolve follows Spotify's short link through spotify.app.link, and read never opens Spotify", async (t) => {
  // Recorded 16 Dec 2026: what spotify.link answered a phone's browser, then spotify.app.link.
  const recorded = {
    "https://spotify.link/zLIDHxA0bKb": "https://spotify.app.link/zLIDHxA0bKb?_p=c6",
    "https://spotify.app.link/zLIDHxA0bKb?_p=c6": "https://open.spotify.com/playlist/7JmS9HKd8g6jNDqFnb1eMe?si=x",
    "https://spotify.link/dead1": "https://apps.apple.com/app/id324684580",
  };
  const asked = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    asked.push(url);
    return recorded[url] ? new Response(null, { status: 307, headers: { location: recorded[url] } }) : new Response("<html>", { status: 200 });
  });
  const ask = async (query) => JSON.parse((await handler({ queryStringParameters: query })).body);

  assert.deepEqual(await ask({ resolve: "https://spotify.link/zLIDHxA0bKb" }), { ok: true, url: "https://open.spotify.com/playlist/7JmS9HKd8g6jNDqFnb1eMe?si=x" });
  assert.deepEqual(await ask({ resolve: "https://spotify.link/dead1" }), { ok: false, reason: "not_allowed" });
  assert.deepEqual(await ask({ url: "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT" }), { ok: false, reason: "not_allowed" });
  assert.equal(asked.length, 3);
  assert.equal(isRelay("https://open.spotify.com/playlist/7JmS9HKd8g6jNDqFnb1eMe"), false);
});

// A page of the shape Instagram's embed page has (26 Nov 2026), with made-up accounts.
const embedPage = (type, header, caption) =>
  `<div class="Embed" data-media-type="${type}"><div class="Header">${header}<div class="HeaderCta"><a class="ViewProfileButton">View profile</a></div></div>` +
  `<img class="EmbeddedMediaImage" src="https://cdn.example/post.jpg" />${caption}<div class="Footer"></div></div>`;

test("instagramEmbed gives a post's embed page and refuses a profile", () => {
  assert.equal(instagramEmbed("https://www.instagram.com/someone/reel/C6HpUPegvtc/?igsh=x"), "https://www.instagram.com/reel/C6HpUPegvtc/embed/captioned/");
  assert.equal(instagramEmbed("https://www.instagram.com/p/DgKzBNcolB7/"), "https://www.instagram.com/p/DgKzBNcolB7/embed/captioned/");
  assert.equal(instagramEmbed("https://www.instagram.com/savayabali/"), null);
});

test("parseInstagramCard reads the account, its verified mark, the account it posted with, their pictures and the caption", () => {
  const header =
    '<div class="CollabAvatarContainer"><a class="CollabAvatar" href="https://www.instagram.com/dj.one/?utm_source=ig_embed"><img src="https://cdn.example/b.jpg" alt="dj.one" /></a>' +
    '<a class="CollabAvatar SecondCollabAvatar" href="https://www.instagram.com/clubnight/?utm_source=ig_embed"><img src="https://cdn.example/a.jpg?x=1&amp;y=2" alt="clubnight" /></a></div>' +
    '<div class="HeaderText"><span class="UsernameText CollabUsernameText">clubnight</span> and <span class="UsernameText CollabUsernameText">dj.one</span></div>' +
    '<div class="HoverCardUserName"><span class="Username">clubnight</span><i class="Sprite VerifiedSprite img"><u>Verified</u></i></div>';
  const caption =
    '<div class="Caption"><a class="CaptionUsername" href="https://www.instagram.com/clubnight/">clubnight</a><br /><br />First show of 2027 <br />Rio<div class="CaptionComments"><a>View all 9 comments</a></div></div>';
  assert.deepEqual(parseInstagramCard(embedPage("GraphImage", header, caption)), {
    name: "clubnight",
    verified: true,
    also: "dj.one",
    kind: "image",
    avatarUrl: "https://cdn.example/a.jpg?x=1&y=2",
    alsoAvatarUrl: "https://cdn.example/b.jpg",
    caption: "First show of 2027 Rio",
  });
});

test("parseInstagramCard reads a reel with no caption, and nothing from a login page", () => {
  const header = '<div class="AvatarContainer"></div><div class="HeaderText"><a class="Username"><span class="UsernameText">someone</span></a></div>';
  assert.deepEqual(parseInstagramCard(embedPage("GraphVideo", header, "")), { name: "someone", kind: "video" });
  assert.equal(parseInstagramCard(page("instagram-login.html")), null);
});
