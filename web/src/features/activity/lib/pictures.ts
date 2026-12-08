/**
 * The Feed's own pictures (design exception 68): how many one message may
 * carry, and the shape each tile is drawn in. The picture itself is never
 * cut in the viewer; only a tile in the list is.
 */

/** The most pictures one message carries, as on Discord's phone app. */
export const MAX_PICTURES = 4;

/** The narrowest and widest shapes a lone picture's tile takes (width over height). */
const TALLEST = 0.5;
const WIDEST = 2;

/**
 * The shape (width over height) of a lone picture's tile in the Feed: the
 * picture's own, within 1:2 and 2:1, so a screenshot of a long chat or a
 * panorama does not take over the list. Beyond those, the tile shows the
 * picture's middle; the full-screen viewer shows all of it.
 *
 * Inputs: the picture's width and height as stored (both above 0).
 * Output: the tile's width over its height.
 * Examples (each one is a test in pictures.test.ts):
 *   tileShape(1280, 960)  → 1.3333…   a landscape photo keeps its shape
 *   tileShape(590, 1280)  → 0.5       a phone screenshot is cut to 1:2
 *   tileShape(1280, 200)  → 2         a panorama is cut to 2:1
 */
export function tileShape(width: number, height: number): number {
  return Math.min(WIDEST, Math.max(TALLEST, width / height));
}

/**
 * What the friend may add to a message that already holds some pictures:
 * the first files up to four in all, and whether some were left out.
 *
 * Inputs: how many pictures the message holds (0 to 4), and the files picked.
 * Output: { take: the files to read, left: true when some did not fit }.
 * Examples (each one is a test in pictures.test.ts):
 *   room(0, [a, b])          → { take: [a, b], left: false }
 *   room(3, [a, b])          → { take: [a], left: true }
 *   room(4, [a])             → { take: [], left: true }
 */
export function room<T>(holding: number, picked: T[]): { take: T[]; left: boolean } {
  const free = Math.max(0, MAX_PICTURES - holding);
  return { take: picked.slice(0, free), left: picked.length > free };
}
