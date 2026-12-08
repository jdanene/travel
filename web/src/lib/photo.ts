/**
 * The photos' pure rules, shared by the profile photo and a place's photo:
 * where to crop and whether the result may be saved. The browser work
 * (decoding, drawing, encoding) is in makePhoto.ts; these functions are
 * what it decides with.
 */

/** The side of the saved photo, in pixels. */
export const PHOTO_SIDE = 160;

/** The longest profile photo the rules accept: database.rules.json, crew/members/$memberId/photo. */
export const PHOTO_MAX_CHARS = 30000;

/** The size the page aims for, about 15 KB of JPEG; past it the page tries a lower quality once. */
export const PHOTO_TARGET_CHARS = 20000;

const PREFIX = "data:image/jpeg;base64,";

/**
 * The centred square of a picture, to draw into the 160 px photo.
 *
 * Inputs: width and height of the decoded picture, in pixels (both above 0).
 * Output: { x, y, side }: the square's top-left corner and its side. The
 * square is as large as the shorter side, centred on the longer one; odd
 * leftovers round down, so the square never leaves the picture.
 * Examples (each one is a test in photo.test.ts):
 *   squareCrop(4032, 3024) → { x: 504, y: 0, side: 3024 }   a landscape phone photo
 *   squareCrop(3, 8)       → { x: 0, y: 2, side: 3 }        a tall one with an odd leftover
 */
export function squareCrop(width: number, height: number): { x: number; y: number; side: number } {
  const side = Math.min(width, height);
  return { x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), side };
}

/**
 * Whether an encoded photo may be saved, by the same test the rules make.
 *
 * Inputs: url — the encoded photo.
 * Output: "ok" within the target size; "big" over the target but within
 * the rules' limit (worth one try at a lower quality); "too-big" over the
 * limit; "not-jpeg" when it is not a JPEG data URL (a browser that cannot
 * encode JPEG hands back PNG).
 * Examples (each one is a test in photo.test.ts):
 *   photoSize("data:image/jpeg;base64,/9j/4AAQ")        → "ok"
 *   photoSize("data:image/png;base64,iVBOR")            → "not-jpeg"
 *   a JPEG data URL of 30001 characters                → "too-big"
 */
export function photoSize(url: string, max = PHOTO_MAX_CHARS, target = PHOTO_TARGET_CHARS): "ok" | "big" | "too-big" | "not-jpeg" {
  if (!url.startsWith(PREFIX)) return "not-jpeg";
  if (url.length > max) return "too-big";
  return url.length > target ? "big" : "ok";
}

/** A place's photo: 640 px on its long side, landscape (database.rules.json, places/custom/$placeId/photo). */
export const PLACE_PHOTO_LONG = 640;
export const PLACE_PHOTO_MAX_CHARS = 80000;

/**
 * The landscape crop of a place's photo and the size it is drawn at: a
 * picture taller than 4:3 loses its top and bottom equally down to 4:3; a
 * wider one keeps its shape. The long side becomes 640 px, never larger
 * than the picture.
 *
 * Inputs: width and height of the decoded picture (both above 0), and the long side.
 * Output: { x, y, w, h } of the crop in the picture, and { width, height } to draw.
 * Examples (each one is a test in photo.test.ts):
 *   landscapeCrop(4032, 3024) → crop the whole picture, draw 640 x 480
 *   landscapeCrop(3000, 4000) → crop 3000 x 2250 from y 875, draw 640 x 480
 */
export function landscapeCrop(width: number, height: number, long = PLACE_PHOTO_LONG) {
  const h = Math.min(height, Math.floor((width * 3) / 4));
  const y = Math.floor((height - h) / 2);
  const scale = Math.min(1, long / width);
  return { x: 0, y, w: width, h, width: Math.round(width * scale), height: Math.round(h * scale) };
}

/**
 * A picture posted in the Feed (design exception 68): a photo shrunk to
 * 1280 px on its long side as a JPEG, or a GIF kept as it is, so it still
 * moves. Each lives outside the trip, at media/{tripId}/{mediaId}, so the
 * trip listener never downloads it (database.rules.json holds the same limits).
 */
export const POST_PHOTO_LONG = 1280;
/** About 250 KB of JPEG; past it the page tries lower qualities. */
export const POST_PHOTO_TARGET_CHARS = 340_000;
/** About 330 KB of JPEG: the most the rules take for a photo. */
export const POST_PHOTO_MAX_CHARS = 450_000;
/** The largest GIF file a friend may post: 2.5 MB. */
export const GIF_MAX_BYTES = 2.5 * 1024 * 1024;
/** That GIF as a data URL: base64 makes 4 characters of every 3 bytes. */
export const GIF_MAX_CHARS = "data:image/gif;base64,".length + 4 * Math.ceil(GIF_MAX_BYTES / 3);

/**
 * The size a Feed photo is drawn at: the whole picture, its long side at
 * most `long` px, never enlarged, with its shape kept.
 *
 * Inputs: width and height of the decoded picture (both above 0), and the long side.
 * Output: { width, height } in whole pixels, each at least 1.
 * Examples (each one is a test in photo.test.ts):
 *   postSize(4032, 3024) → { width: 1280, height: 960 }   a landscape phone photo
 *   postSize(800, 600)   → { width: 800, height: 600 }    a small one stays as it is
 *   postSize(10, 20000)  → { width: 1, height: 1280 }     a very thin strip keeps a pixel of width
 */
export function postSize(width: number, height: number, long = POST_PHOTO_LONG): { width: number; height: number } {
  const scale = Math.min(1, long / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * A GIF's width and height, read from its first ten bytes ("GIF87a" or
 * "GIF89a", then the width and the height, each two bytes, low byte first),
 * so a GIF keeps its place in the Feed before it loads, with no decoding.
 *
 * Inputs: the start of the file's bytes (ten or more).
 * Output: { width, height }, or null when the bytes are not a GIF or a side is 0.
 * Examples (each one is a test in photo.test.ts):
 *   the bytes of "GIF89a" then 0x40 0x01 0xf0 0x00 → { width: 320, height: 240 }
 *   a PNG's bytes                                    → null
 *   "GIF89a" with a width of 0                       → null
 */
export function gifSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 10) return null;
  const head = String.fromCharCode(...bytes.slice(0, 6));
  if (head !== "GIF87a" && head !== "GIF89a") return null;
  const width = bytes[6] | (bytes[7] << 8);
  const height = bytes[8] | (bytes[9] << 8);
  return width && height ? { width, height } : null;
}
