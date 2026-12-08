import { push, ref } from "firebase/database";
import type { MediaItem } from "../types/trip";
import { read } from "./db";
import { database } from "./firebase";
import * as paths from "./paths";

/**
 * The Feed's pictures (design exception 68), kept outside the trip at
 * media/{tripId}/{mediaId} so the trip listener never downloads them. A
 * picture is read once, when its line comes into view, and kept on this
 * device: in memory for the page, and in the browser's own database
 * (IndexedDB) for the next visit, so each phone downloads each picture once.
 * The database's free plan has 10 GB of downloads a month; this is how the
 * Feed stays inside it.
 *
 * It does not write pictures: a post writes its pictures with its line, in
 * one write (features/activity/api/activity.ts). It does not evict: a
 * browser short of room clears the store itself, and the picture is read
 * again.
 */

/** What a read gives: the picture as a data URL, "gone" when nothing is stored, or "failed" (no connection, refused). */
export type PictureRead = { ok: true; url: string } | { ok: false; reason: "gone" | "failed" };

/** How long the browser's store may take before the picture is read from the database instead. */
const STORE_WAIT_MS = 2000;
/** How long a read from the database may take before the tile offers "Try again" (a picture is at most a few MB). */
const READ_WAIT_MS = 30_000;

const kept = new Map<string, string>();
const reading = new Map<string, Promise<PictureRead>>();
const STORE = "pictures";
let opened: Promise<IDBDatabase | null> | null = null;

/**
 * Makes a new picture id the way push() does: time-ordered and made on this
 * device, with nothing written.
 * Inputs: the trip. Output: a fresh id, such as "-OD3x…".
 * Examples (checked on the emulator): two calls a moment apart → two different ids
 */
export function newMediaId(tripId: string): string {
  return push(ref(database, paths.media(tripId))).key!;
}

/**
 * Keeps a picture this device made, so its own post draws at once, before
 * the server has it, and is never downloaded back.
 * Inputs: the trip, the picture's id, its data URL. Output: none.
 * Examples (checked on the emulator): post a photo → its tile draws from here with no read
 */
export function keepPicture(tripId: string, mediaId: string, url: string): void {
  const key = `${tripId}/${mediaId}`;
  kept.set(key, url);
  void store("readwrite", (pictures) => pictures.put(url, key));
}

/**
 * Reads one picture: from memory, else from this browser's store, else
 * once from the database. Two tiles asking at once share one read. A store
 * that does not answer in 2 s is passed over; a database read with no
 * answer in 30 s counts as failed. Nothing retries; the tile offers "Try again".
 *
 * Inputs: the trip and the picture's id.
 * Output: { ok: true, url }, or { ok: false, reason }: "gone" when the
 * picture was deleted, "failed" when the read did not complete.
 * Examples (checked on the emulator with two profiles):
 *   KA's photo, first view on RB's phone   → one read of media/{trip}/{id}, then the photo
 *   the same photo after a reload          → from the browser's store, no read
 *   the database stopped, nothing kept     → { ok: false, reason: "failed" } after 30 s
 */
export function readPicture(tripId: string, mediaId: string): Promise<PictureRead> {
  const key = `${tripId}/${mediaId}`;
  const now = kept.get(key);
  if (now) return Promise.resolve({ ok: true, url: now });
  const already = reading.get(key);
  if (already) return already;
  const next = (async (): Promise<PictureRead> => {
    const local = await within(STORE_WAIT_MS, store<string>("readonly", (pictures) => pictures.get(key)));
    if (typeof local === "string") {
      kept.set(key, local);
      return { ok: true, url: local };
    }
    const result = await within(READ_WAIT_MS, read<MediaItem>(paths.mediaItem(tripId, mediaId)));
    if (!result?.ok) return { ok: false, reason: "failed" };
    if (!result.value?.data) return { ok: false, reason: "gone" };
    keepPicture(tripId, mediaId, result.value.data);
    return { ok: true, url: result.value.data };
  })();
  reading.set(key, next);
  void next.finally(() => reading.delete(key));
  return next;
}

/** The promise's value, or undefined when it takes longer than ms; the promise itself runs on. */
function within<T>(ms: number, promise: Promise<T>): Promise<T | undefined> {
  return Promise.race([promise, new Promise<undefined>((resolve) => window.setTimeout(resolve, ms))]);
}

/**
 * Runs one request on the browser's picture store. A private window, a
 * browser with no IndexedDB, or a full disk gives undefined: the picture is
 * then read from the database as if it were never kept.
 */
async function store<T>(mode: IDBTransactionMode, run: (pictures: IDBObjectStore) => IDBRequest): Promise<T | undefined> {
  const db = await open();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const request = run(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result as T);
      request.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

function open(): Promise<IDBDatabase | null> {
  opened ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open("travel-media", 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opened;
}
