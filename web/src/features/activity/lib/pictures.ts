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

/** The parts of a paste's or a drop's data that carried() reads; a browser's DataTransfer has them all. */
export interface Carrier<F extends { name: string }> {
  files?: ArrayLike<F> | null;
  items?: ArrayLike<{ kind: string; getAsFile(): F | null }> | null;
  getData(type: string): string;
}

/**
 * What a paste or a drop brings for the message bar (design exception 68):
 * its files, whether its words are only those files' names, and whether,
 * with no file, it is a picture from a web page. A photo copied on a
 * computer often pastes its file name as words too; a picture dragged from
 * another tab often arrives as its address, not as a file. Neither is
 * fetched: the page never reads a picture from an outside address.
 *
 * Inputs: data — a paste's clipboardData or a drop's dataTransfer, read
 *   during that event (a browser hides the data while the drag is on its way).
 * Output: { files, namesOnly, webPicture }:
 *   files — every file carried, in order (read from the items when the
 *     file list is empty); non-images included, so the tray can say why it
 *     left one out;
 *   namesOnly — true when there are files and every line of the words is
 *     one of their names, so pasting the words would only add "IMG_2041.jpg";
 *   webPicture — true when no file came but the words or the address are a
 *     picture's (an <img>, or an address ending .jpg, .png, .gif, .webp,
 *     .avif or .heic, or a data:image address).
 * Examples (each one is a test in pictures.test.ts):
 *   a screenshot pasted on a Mac          → { files: [shot.png], namesOnly: false, webPicture: false }
 *   a photo copied in Finder              → { files: [IMG_2041.jpg], namesOnly: true, webPicture: false }
 *   a picture dragged from another tab    → { files: [], namesOnly: false, webPicture: true }
 *   a link to a web page dragged in       → { files: [], namesOnly: false, webPicture: false }
 */
export function carried<F extends { name: string }>(data: Carrier<F>): { files: F[]; namesOnly: boolean; webPicture: boolean } {
  let files = Array.from(data.files ?? []);
  if (files.length === 0) {
    files = Array.from(data.items ?? [])
      .filter((item) => item.kind === "file")
      .map((item) => item.getAsFile())
      .filter((file): file is F => file !== null);
  }
  const read = (type: string) => {
    try {
      return data.getData(type) ?? "";
    } catch {
      return ""; // A type the browser will not hand over counts as none.
    }
  };
  if (files.length > 0) {
    const names = new Set(files.map((file) => file.name));
    const lines = read("text/plain")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    return { files, namesOnly: lines.length > 0 && lines.every((line) => names.has(line)), webPicture: false };
  }
  const address = read("text/uri-list")
    .split(/\r?\n/)
    .find((line) => line.trim() && !line.startsWith("#"))
    ?.trim();
  const webPicture = /<img\b/i.test(read("text/html")) || (!!address && (/^data:image\//i.test(address) || /\.(jpe?g|png|gif|webp|avif|heic)([?#]|$)/i.test(address)));
  return { files, namesOnly: false, webPicture };
}
