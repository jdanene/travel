import dataUrl from "emoji-picker-element-data/en/emojibase/data.json?url";
import { emoteUrl, GROUPS, loadGroups, readySearch, recentChoices, twemojiUrl } from "./emoji";
import { warmOrder } from "./emojiSet";
import { warmEmotes } from "./emotes";
import { klipyCategories, klipyItems, klipyOn, type KlipyKind } from "./klipy";

/**
 * Readies the emoji panel before anyone taps it (owner, 25 Nov 2026:
 * "everything should be loaded at the splash"). The splash runs it while
 * it plays (app/prewarmEmoji.ts), and the trip page runs it at its first
 * idle moment, for a friend who came straight to the trip. The trip page
 * readies the GIF and sticker tabs too (owner, 13 Dec 2026: "gifs should
 * preload as well similar to how the emojis do").
 */

/** Pictures fetched at once (each under 1 KB compressed, at low priority): enough to hide the link's delay, few enough to leave room for the page's own loads. */
const AT_ONCE = 16;
/** Failed fetches (no connection) after which the warm-up stops, so an offline phone makes no stream of errors. */
const GIVE_UP_AFTER = 3;
/** This device fetched every grid picture for this emoji file (the pictures are cached for a year, by name). */
const DONE = "travel.feed.emojiWarm";
/** Category pictures fetched per kind: the tiles a GIF or sticker tab shows before any scroll. */
const GIF_TILES = 12;

let running: Promise<void> | null = null;
let gifsRunning: Promise<void> | null = null;
/** Resolves once the emoji panel's first screen is fetched, or its warm-up ended without it; the GIF warm-up waits for it. */
let firstScreenFetched: () => void = () => undefined;
const emojiFirstScreen = new Promise<void>((done) => {
  firstScreenFetched = done;
});

/**
 * Fetches what the emoji panel shows into the browser's cache, most needed
 * first, at most sixteen at a time, low priority, once per page: the grid's
 * list (the emoji file), the first screen's Twemoji pictures (Frequently
 * Used, the group strip, the first rows of Smileys), 7TV's "Emotes" row and
 * its pictures, the search index (IndexedDB), then every other picture in
 * the grid's order. Pictures are fetched, not drawn, so nothing is decoded
 * until the panel shows it. A device that fetched them all for this emoji
 * file skips them next time. Offline, it does nothing. On Save-Data or a 2g link it fetches the
 * list and the first screen only (about 60 KB), not the rest (about 1.5 MB)
 * nor 7TV's pictures (about 2.5 MB). It stops after three failed fetches,
 * and every failure is silent: a picture it missed loads when shown, as before.
 *
 * Inputs: none. Output: resolves when done or stopped; never rejects.
 * Examples (checked in Chrome on the emulator):
 *   a fresh profile on the splash → the emoji file, ~100 first-screen pictures, one 7TV call and 60 emote pictures, then ~1,770 more pictures
 *   the next visit               → the emoji file from the cache, 7TV's row from the device, no picture fetched
 *   the link drops mid-way       → a few failed fetches, then it stops
 */
export function warmEmojiPanel(): Promise<void> {
  running ??= warmUp()
    .catch(() => undefined)
    .finally(firstScreenFetched);
  return running;
}

/**
 * Readies the panel's GIFs and Stickers tabs, so each opens on its tiles
 * drawn. Once per page, after the emoji panel's first screen, it asks
 * KLIPY for each kind's categories and first trending page (four calls,
 * kept by lib/klipy.ts for the page's life, so an opened tab shares them
 * and asks nothing again), then fetches the first twelve category
 * pictures of each kind at low priority. Only the trip page runs it: a
 * splash on its own leaves its page, and KLIPY's answers with it.
 * Offline, or in a build with no KLIPY key, it does nothing; on Save-Data
 * or a 2g link it asks for the lists only. Every failure is silent: the
 * tab asks again when opened and shows its own "Try again".
 *
 * Inputs: none. Output: resolves when done; never rejects.
 * Examples (checked in Chrome on the emulator):
 *   the trip page, then GIFs → the tiles drawn at once, no KLIPY call on opening
 *   offline                  → no call; GIFs says "GIFs didn't load." as before
 */
export function warmGifPanel(): Promise<void> {
  gifsRunning ??= warmGifs().catch(() => undefined);
  return gifsRunning;
}

async function warmGifs(): Promise<void> {
  if (!klipyOn || !navigator.onLine) return;
  void warmEmojiPanel();
  await emojiFirstScreen;
  const kinds: KlipyKind[] = ["gifs", "stickers"];
  const tiles = await Promise.all(
    kinds.map((kind) => {
      klipyItems(kind, "", 1).catch(() => undefined);
      return klipyCategories(kind).catch(() => []);
    }),
  );
  if (leanLink()) return;
  await new Fetcher().all(
    tiles.flatMap((list) => list.slice(0, GIF_TILES).map((tile) => tile.preview)),
    true,
  );
}

/** True on Save-Data or a 2g link, where the warm-ups fetch only what a first screen needs. */
function leanLink(): boolean {
  const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !!net && (net.saveData === true || /2g/.test(net.effectiveType ?? ""));
}

async function warmUp(): Promise<void> {
  const lean = leanLink();
  if (!navigator.onLine) return;
  // 7TV first, as it is the slowest to answer (or read from the device); its pictures wait for the first screen.
  const row = lean ? null : warmEmotes();
  // Its failure is shown by the panel ("Emotes didn't load."); here it is only noted, so the console stays quiet.
  row?.catch(() => undefined);
  const groups = await loadGroups();
  let done = false;
  try {
    done = localStorage.getItem(DONE) === dataUrl;
  } catch {
    // Storage refused: fetch again; every picture is a cache hit.
  }
  const { first, rest } = warmOrder(
    recentChoices().flatMap((choice) => (choice.kind === "emoji" ? [choice.char] : [])),
    GROUPS.map((group) => group.icon),
    GROUPS.map((group) => (groups.get(group.id) ?? []).map((emoji) => emoji.char)),
  );
  const fetcher = new Fetcher();
  if (!done) await fetcher.all(first.map(twemojiUrl));
  firstScreenFetched();
  if (!row) return;
  // 7TV's row and the search index side by side: one waits on 7TV, the other on this device's storage.
  await Promise.all([
    row.then(
      (emotes) => fetcher.all(emotes.map((emote) => emoteUrl(emote.id)), true),
      () => undefined,
    ),
    readySearch().catch(() => undefined),
  ]);
  if (done) return;
  await fetcher.all(rest.map(twemojiUrl));
  if (fetcher.failed === 0) {
    try {
      localStorage.setItem(DONE, dataUrl);
    } catch {
      // Storage refused: the next page checks the cache again.
    }
  }
}

/** Fetches into the cache, a few at a time, and stops for good after a few failures. */
class Fetcher {
  failed = 0;

  /**
   * Fetches every address, at most AT_ONCE at a time, and reads each answer
   * through so the browser keeps it. An answer like 404 is fine (that file
   * is missing, not the connection); a failed fetch counts, and after three
   * nothing more is fetched.
   * Inputs: the addresses; whether they are another site's (7TV's or KLIPY's CDN), fetched as an <img> would, with no referrer.
   * Output: resolves when all are done or skipped.
   * Examples (checked in Chrome): 100 Twemoji files → 100 requests, 16 in flight at most
   */
  async all(urls: string[], elsewhere = false): Promise<void> {
    let next = 0;
    const lane = async () => {
      while (next < urls.length && this.failed < GIVE_UP_AFTER) {
        const url = urls[next++];
        try {
          const answer = await fetch(url, elsewhere ? { mode: "no-cors", credentials: "include", referrerPolicy: "no-referrer", priority: "low" } : { priority: "low" });
          await answer.arrayBuffer();
        } catch {
          this.failed++;
        }
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, lane));
  }
}
