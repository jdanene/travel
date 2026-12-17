/**
 * Instagram and TikTok videos (exception 36), and Spotify and Apple Music
 * (exception 76): which addresses in a message's words, or in a place's
 * link, play in place, and the player each one gets. Shared by the Feed and
 * the map (exception 58). Nothing is stored; it is read from the words each
 * time they are drawn. A "video" here is anything that plays in place: a
 * video, or a song, an album, a playlist or a podcast in a music player.
 */

export type VideoSite = "instagram" | "tiktok" | "spotify" | "apple";

/** The sites whose player is a music player (exception 76): a strip of the service's own height, not a picture box. */
export const MUSIC_SITES: ReadonlySet<VideoSite> = new Set<VideoSite>(["spotify", "apple"]);

/** A piece of a message's words: plain text, or an address that may play in place, drawn as a link. */
export type Piece = { kind: "text"; text: string } | { kind: "link"; href: string; label: string };

/** The message's first video: its player when the address holds the id, else the short link to look up. */
export interface Video {
  site: VideoSite;
  /** The address as the friend wrote it, for the link that opens the site. */
  href: string;
  /** The player's address, when the address holds the post's id. */
  player?: string;
  /** A short or share link whose id must be looked up first (the link reader's ?resolve). */
  lookup?: string;
}

export interface Message {
  pieces: Piece[];
  video: Video | null;
  /** True when the words are the video's address and nothing else: the player stands alone. */
  linkOnly: boolean;
}

// An address runs to the next space; what ends a sentence is not part of it.
const ADDRESS = /https?:\/\/[^\s<>"]+/gi;
const TRAILING = /[.,!?;:'")\]}…]+$/;
const INSTAGRAM = /^(?:www\.|m\.)?instagram\.com$/;
const TIKTOK = /^(?:(?:www|m|vm|vt)\.)?tiktok\.com$/;
// spotify.link is the short link Spotify's Share button gives; spotify.app.link is where it sends a phone first.
const SPOTIFY = /^(?:open\.spotify\.com|spotify\.(?:app\.)?link)$/;
const SPOTIFY_SHORT = /^spotify\.(?:app\.)?link$/;
// geo.music.apple.com is an older Share address; it takes the same paths as music.apple.com.
const APPLE = /^(?:geo\.)?music\.apple\.com$/;

/**
 * Reads a message's words for Instagram, TikTok, Spotify and Apple Music
 * addresses. Each becomes a link; the first one that plays (or a short link
 * that may) also gets the player. Addresses on other sites stay plain text.
 *
 * Inputs: text — a message's or a reply's stored words.
 * Output: the pieces to draw in order, the first video, and whether the
 * words are that video's address alone.
 * Examples (tests in players.test.ts):
 *   "https://www.instagram.com/reel/C6HpUPegvtc/?igsh=x"
 *     → one link, video { player: "https://www.instagram.com/reel/C6HpUPegvtc/embed/" }, linkOnly
 *   "lol https://vm.tiktok.com/ZMkyTWLpV/!!"
 *     → "lol ", the link (no "!!"), "!!"; video { lookup: "https://vm.tiktok.com/ZMkyTWLpV/" }
 *   "see https://example.com" → one text piece, no video
 *   "https://www.instagram.com/savayabali/" → a link, no video (a profile)
 */
export function readMessage(text: string): Message {
  const pieces: Piece[] = [];
  let video: Video | null = null;
  let from = 0;
  for (const found of text.matchAll(ADDRESS)) {
    const href = found[0].replace(TRAILING, "");
    const url = parse(href);
    const site = url && siteOf(url);
    if (!url || !site) continue;
    const start = found.index ?? 0;
    if (start > from) pieces.push({ kind: "text", text: text.slice(from, start) });
    pieces.push({ kind: "link", href, label: labelOf(url) });
    from = start + href.length;
    if (!video) {
      const player = playerOf(url);
      if (player) video = { site, href, player };
      else if (isShortLink(url)) video = { site, href, lookup: url.href };
    }
  }
  if (from < text.length) pieces.push({ kind: "text", text: text.slice(from) });
  const linkOnly = !!video && pieces.every((piece) => (piece.kind === "link" ? piece.href === video?.href : !piece.text.trim()));
  return { pieces, video, linkOnly };
}

/**
 * The player for an address that names its post: Instagram's embed page
 * for a post, reel or video, TikTok's Embed Player for a video, and
 * Spotify's and Apple Music's embed players for what they play
 * (spotifyPlayer, applePlayer). A TikTok photo post, a short link, a
 * profile, a story or another site has none (the player answered "Video
 * currently unavailable" for a public photo post, and TikTok's oEmbed
 * refuses one; checked 25 Nov 2026).
 *
 * Inputs: url — any parsed address (a friend's, or a short link's target).
 * Output: the player's https address, or null.
 * Examples (tests in players.test.ts):
 *   instagram.com/<user>/reel/C6HpUPegvtc → "https://www.instagram.com/reel/C6HpUPegvtc/embed/"
 *   instagram.com/p/CgVLB1Dj3Ow           → "https://www.instagram.com/p/CgVLB1Dj3Ow/embed/"
 *   tiktok.com/@/video/7620909821147073813?_r=1 → "https://www.tiktok.com/player/v1/7620909821147073813"
 *   tiktok.com/@charles.tibedo/photo/7647159449706040606 → null
 *   instagram.com/stories/savaya/1234567890 → null; instagram.com/share/reel/BBumGiQdP6 → null (a share link)
 */
export function playerOf(url: URL): string | null {
  const parts = url.pathname.split("/").filter(Boolean);
  if (INSTAGRAM.test(url.hostname)) {
    // /p/<code>, /reel/<code>, /reels/<code>, /tv/<code>, with an optional user name before it; /share/reel/<token> is a share link.
    if (parts[0] === "share") return null;
    const at = parts.findIndex((part, index) => index <= 1 && /^(p|reels?|tv)$/.test(part));
    const code = at >= 0 ? parts[at + 1] : undefined;
    if (!code || !/^[A-Za-z0-9_-]{5,40}$/.test(code)) return null;
    return `https://www.instagram.com/${parts[at] === "p" ? "p" : "reel"}/${code}/embed/`;
  }
  if (TIKTOK.test(url.hostname) && !/^(vm|vt)\./.test(url.hostname)) {
    // /@<user>/video/<id>; a short link's target has an empty user ("/@/video/<id>").
    const [user, kind, id] = parts;
    if (!user?.startsWith("@") || kind !== "video" || !/^\d{8,25}$/.test(id ?? "")) return null;
    return `https://www.tiktok.com/player/v1/${id}`;
  }
  if (url.hostname === "open.spotify.com") return spotifyPlayer(parts);
  if (APPLE.test(url.hostname)) return applePlayer(parts, url.searchParams.get("i"));
  return null;
}

/**
 * Spotify's embed player for an open.spotify.com address: a track, an
 * album, a playlist, a podcast episode or a show. The language part
 * ("/intl-de/") and the share query ("?si=…") are dropped. An artist, a
 * user, a search, or an id that is not Spotify's 22 letters and digits
 * gets none.
 *
 * Inputs: parts — the address's path, split at "/", empty parts dropped.
 * Output: "https://open.spotify.com/embed/<kind>/<id>", or null.
 * Examples (tests in players.test.ts):
 *   open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=x   → "https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT"
 *   open.spotify.com/intl-de/album/1DFixLWuPkv3KT3TnV35m3 → "https://open.spotify.com/embed/album/1DFixLWuPkv3KT3TnV35m3"
 *   open.spotify.com/artist/0TnOYISbd1XYRBk9myaseg        → null
 *   open.spotify.com/track/abc                            → null (not an id)
 */
function spotifyPlayer(parts: string[]): string | null {
  const rest = parts.filter((part, index) => !(index === 0 && /^intl-[a-z]{2}(?:-[a-z]{2,4})?$/i.test(part)));
  // A friend may paste an embed's own address; it names the same thing.
  if (rest[0] === "embed") rest.shift();
  const [kind, id] = rest;
  if (rest.length !== 2 || !/^(track|album|playlist|episode|show)$/.test(kind ?? "") || !/^[A-Za-z0-9]{22}$/.test(id ?? "")) return null;
  return `https://open.spotify.com/embed/${kind}/${id}`;
}

/**
 * Apple Music's embed player for a music.apple.com address: an album or a
 * playlist, in its storefront ("us", "gb"). An album address with ?i=<id>
 * is that song of the album: Apple's Share button writes a song that way.
 * The name part of the path is dropped. A song's own address (/song/<id>)
 * gets none here: Apple's embed draws only its grey placeholder for it, so
 * its album is looked up first (isShortLink). A music video gets none: the
 * embed drew only that placeholder for it too, with or without its name
 * (both checked 16 Dec 2026, 15 s each), so it stays a link. A station, a
 * radio show, an artist, a curator or a bad id gets none.
 *
 * Inputs: parts — the address's path, split at "/", empty parts dropped;
 * song — the address's ?i= value, or null.
 * Output: "https://embed.music.apple.com/<storefront>/<kind>/<id>", with
 * "?i=<song>" for an album's song; or null.
 * Examples (tests in players.test.ts):
 *   music.apple.com/us/album/random-access-memories/617154241?i=617154366 → "https://embed.music.apple.com/us/album/617154241?i=617154366"
 *   music.apple.com/gb/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb → "https://embed.music.apple.com/gb/playlist/pl.f4d106fed2bd41149aaacabb233eb5eb"
 *   music.apple.com/us/song/get-lucky/617154366 → null (looked up)
 *   music.apple.com/us/music-video/one-more-time/981695406 → null
 *   music.apple.com/us/station/apple-music-1/ra.978194965 → null
 */
function applePlayer(parts: string[], song: string | null): string | null {
  const [storefront, kind] = parts;
  const id = parts.length === 3 || parts.length === 4 ? parts[parts.length - 1] : undefined;
  if (!/^[a-z]{2}$/.test(storefront ?? "") || !id) return null;
  if (kind === "playlist") return /^pl\.[A-Za-z0-9-]{4,80}$/.test(id) ? `https://embed.music.apple.com/${storefront}/playlist/${id}` : null;
  if (kind !== "album" || !/^\d{1,15}$/.test(id)) return null;
  const track = song && /^\d{1,15}$/.test(song) ? `?i=${song}` : "";
  return `https://embed.music.apple.com/${storefront}/album/${id}${track}`;
}

/**
 * How tall a music player is, in CSS pixels: the height each service gives
 * its own embed, so nothing inside it scrolls and no empty band shows. A
 * Spotify track or episode is the compact player; an album, a playlist or
 * a show lists its tracks. An Apple Music song (an album's ?i=) is one
 * row; an album or a playlist lists its tracks.
 *
 * Inputs: player — an address spotifyPlayer or applePlayer made.
 * Output: 152, 352, 175 or 450.
 * Examples (tests in players.test.ts):
 *   "https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT"    → 152
 *   "https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M" → 352
 *   "https://embed.music.apple.com/us/album/617154241?i=617154366"   → 175 (a song, though the path says album)
 *   "https://embed.music.apple.com/us/album/617154241"               → 450
 */
export function musicHeight(player: string): number {
  if (player.startsWith("https://open.spotify.com/")) return /\/embed\/(?:track|episode)\//.test(player) ? 152 : 352;
  return /\?i=/.test(player) ? 175 : 450;
}

/**
 * The storefront and id of an Apple Music song's own address, whose album
 * must be looked up before Apple's embed can play it (applePlayer).
 *
 * Inputs: url — any parsed address.
 * Output: { storefront, id }, or null for anything but music.apple.com/<storefront>/song/[<name>/]<id>.
 * Examples (tests in players.test.ts):
 *   music.apple.com/us/song/get-lucky/617154366 → { storefront: "us", id: "617154366" }
 *   music.apple.com/us/album/617154241?i=617154366 → null (its player is known)
 */
export function appleSong(url: URL): { storefront: string; id: string } | null {
  if (!APPLE.test(url.hostname)) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  const [storefront, kind] = parts;
  const id = parts[parts.length - 1];
  if (kind !== "song" || (parts.length !== 3 && parts.length !== 4) || !/^[a-z]{2}$/.test(storefront ?? "") || !/^\d{1,15}$/.test(id ?? "")) return null;
  return { storefront, id };
}

/**
 * Whether an address needs a lookup before it plays: a short or share link
 * that points to a post whose id it does not hold (the link reader is
 * asked where it goes), or an Apple Music song's own address (Apple's
 * public lookup is asked for its album, appleSong).
 * Inputs: url — a parsed Instagram, TikTok, Spotify or Apple Music address.
 * Output: true for vm.tiktok.com/<code>, vt.tiktok.com/<code>, tiktok.com/t/<code>, instagram.com/share/…,
 * spotify.link/<code>, spotify.app.link/<code> and music.apple.com/<storefront>/song/….
 * Examples (tests in players.test.ts): https://vt.tiktok.com/ZS9bVfWa6/ → true; https://www.tiktok.com/@savaya → false;
 *   https://spotify.link/zLIDHxA0bKb → true; https://music.apple.com/us/song/get-lucky/617154366 → true
 */
export function isShortLink(url: URL): boolean {
  const parts = url.pathname.split("/").filter(Boolean);
  if (SPOTIFY_SHORT.test(url.hostname)) return parts.length === 1 && /^[A-Za-z0-9_-]{4,40}$/.test(parts[0]);
  if (APPLE.test(url.hostname)) return !!appleSong(url);
  if (/^(vm|vt)\.tiktok\.com$/.test(url.hostname)) return parts.length === 1;
  if (TIKTOK.test(url.hostname)) return parts[0] === "t" && parts.length === 2;
  if (INSTAGRAM.test(url.hostname)) return parts[0] === "share" && parts.length >= 2 && parts.length <= 3;
  return false;
}

/** What Instagram's frame draws around the picture: a 54 px header above it and a footer below, 208 to 210.5 px in all (measured 25 and 26 Nov 2026 on a reel and two photo posts, at 182, 256 and 284 px wide). The larger figure plus a hair, so a box ends inside its picture and never shows the footer's white edge. */
const INSTAGRAM_CHROME = 211;

/** How the Feed shows an Instagram frame: the box's height for each unit of width, and whether the frame is zoomed so a tall video fills the box. */
export interface Crop {
  tall: number;
  zoom: boolean;
}

/**
 * The crop that shows only the picture of an Instagram frame (exception
 * 40). The frame draws the picture across its full width, at most 4:5
 * tall; a reel's 9:16 video sits in the middle of that with black bars.
 * So a reel is zoomed until the video fills a 9:16 box, and a post's box
 * takes its picture's own shape. The frame says its height in a message;
 * until it does, a reel is taken as 9:16 and a post as 4:5.
 *
 * Inputs: reel — the address is a reel's; frame — the frame's width on the
 * page and the height it reported, when it has.
 * Output: the box's shape and whether to zoom.
 * Examples (tests in players.test.ts):
 *   a reel, nothing reported          → { tall: 16/9, zoom: true }
 *   a reel, 284 wide reports 563      → { tall: 16/9, zoom: true } (its picture is 4:5: (563 − 211) / 284 is 1.24)
 *   a reel, 284 wide reports 492      → { tall: 0.989, zoom: false } (a square video: shown whole)
 *   a post, nothing reported          → { tall: 1.25, zoom: false }
 *   a post, 256 wide reports 430      → { tall: 0.855, zoom: false } (a 219 px box over a 219.6 px photo)
 *   a post, 182 wide reports 150      → { tall: 0.5, zoom: false } (a height that makes no sense is held to a wide strip)
 */
export function instagramCrop(reel: boolean, frame?: { width: number; height: number }): Crop {
  if (!frame || !(frame.width > 0)) return reel ? { tall: 16 / 9, zoom: true } : { tall: 1.25, zoom: false };
  const picture = Math.min(1.34, Math.max(0.5, (frame.height - INSTAGRAM_CHROME) / frame.width));
  if (reel && Math.abs(picture - 1.25) < 0.04) return { tall: 16 / 9, zoom: true };
  return { tall: Math.round(picture * 1000) / 1000, zoom: false };
}

function parse(href: string): URL | null {
  try {
    return new URL(href);
  } catch {
    return null;
  }
}

function siteOf(url: URL): VideoSite | null {
  if (INSTAGRAM.test(url.hostname)) return "instagram";
  if (TIKTOK.test(url.hostname)) return "tiktok";
  if (SPOTIFY.test(url.hostname)) return "spotify";
  if (APPLE.test(url.hostname)) return "apple";
  return null;
}

/** The link's words: the address without "https://", "www." or the query, at most 32 characters. */
function labelOf(url: URL): string {
  const label = `${url.hostname.replace(/^(www|m)\./, "")}${url.pathname.replace(/\/$/, "")}`;
  return label.length > 32 ? `${label.slice(0, 31)}…` : label;
}
