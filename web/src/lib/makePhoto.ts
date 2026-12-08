import {
  GIF_MAX_BYTES,
  gifSize,
  landscapeCrop,
  PHOTO_SIDE,
  PLACE_PHOTO_MAX_CHARS,
  photoSize,
  POST_PHOTO_LONG,
  POST_PHOTO_MAX_CHARS,
  POST_PHOTO_TARGET_CHARS,
  postSize,
  squareCrop,
} from "./photo";

/** A saved photo as a data URL, with the size it is drawn at, or the reason it was refused. */
export type PhotoResult = { ok: true; url: string; width: number; height: number } | { ok: false; message: string };

/** The refusals the page shows under "Add a photo"; recorded in design/app/README.md, exception 7. */
export const PHOTO_ERRORS = {
  notImage: "That file is not a photo. Pick another.",
  unreadable: "That photo could not be read. Try another.",
  tooBig: "That photo is too large to save. Try another.",
  /** A Feed picture only (design exception 68). */
  gifTooBig: "That GIF is over 2.5 MB. Pick a smaller one.",
};

/** The photos the app keeps: a member's 160 px square, a place's 640 px landscape, and a Feed picture (exception 68). */
export type PhotoShape = "face" | "place" | "post";

/** A Feed photo's JPEG qualities, tried in turn until one is within the target size, and its long sides, tried in turn while too large. */
const POST_QUALITIES = [0.8, 0.65, 0.5];
const POST_LONG_SIDES = [POST_PHOTO_LONG, 960];

/**
 * Turns a picked file into the photo the database keeps, as a JPEG data
 * URL: for a face the centred square, 160 px, at 0.8 (0.6 once over the
 * target size); for a place a 4:3-at-most landscape, 640 px on the long
 * side, at 0.75 (0.55 once over 80 000 characters); for a Feed picture the
 * whole photo, 1280 px on the long side, at 0.8 (then 0.65, then 0.5, while
 * over about 250 KB; a picture still too large tries once more at 960 px),
 * or a GIF exactly as it is, so it still moves, up to
 * 2.5 MB. Over the rules' limit it refuses with the reason.
 *
 * It decodes with createImageBitmap, which honours the photo's rotation,
 * and falls back to an img element for browsers without it. A HEIC file
 * that the browser cannot decode, a broken file, or a file too large to
 * decode lands in "could not be read". Nothing is sent anywhere.
 *
 * Inputs: file — from an input with accept="image/*"; shape — "face" (the default), "place" or "post".
 * Output: { ok: true, url, width, height } or { ok: false, message } in the page's words.
 * Examples (checked in Chrome at 375 px):
 *   a 4032 x 3024 JPEG   → { ok: true, url: "data:image/jpeg;base64,…" } of about 8000 characters
 *   a .txt file          → { ok: false, message: "That file is not a photo. Pick another." }
 *   a broken .jpg        → { ok: false, message: "That photo could not be read. Try another." }
 *   the same JPEG, "post" → 1280 x 960, about 200 000 characters
 *   a 3 MB GIF, "post"   → { ok: false, message: "That GIF is over 2.5 MB. Pick a smaller one." }
 */
export async function makePhoto(file: File, shape: PhotoShape = "face"): Promise<PhotoResult> {
  if (!file.type.startsWith("image/")) return { ok: false, message: PHOTO_ERRORS.notImage };
  if (shape === "post" && file.type === "image/gif") return keepGif(file);
  let picture: ImageBitmap | HTMLImageElement;
  try {
    picture = await decode(file);
  } catch {
    return { ok: false, message: PHOTO_ERRORS.unreadable };
  }
  const width = "naturalWidth" in picture ? picture.naturalWidth : picture.width;
  const height = "naturalHeight" in picture ? picture.naturalHeight : picture.height;
  if (!width || !height) return { ok: false, message: PHOTO_ERRORS.unreadable };

  const canvas = document.createElement("canvas");
  if (shape === "post") return drawPost(canvas, picture, width, height);
  const crop = shape === "face" ? squareCrop(width, height) : null;
  const wide = shape === "place" ? landscapeCrop(width, height) : null;
  canvas.width = wide ? wide.width : PHOTO_SIDE;
  canvas.height = wide ? wide.height : PHOTO_SIDE;
  const context = canvas.getContext("2d");
  if (!context) return { ok: false, message: PHOTO_ERRORS.unreadable };
  context.imageSmoothingQuality = "high";
  if (wide) context.drawImage(picture, wide.x, wide.y, wide.w, wide.h, 0, 0, wide.width, wide.height);
  else if (crop) context.drawImage(picture, crop.x, crop.y, crop.side, crop.side, 0, 0, PHOTO_SIDE, PHOTO_SIDE);
  if ("close" in picture) picture.close();

  const sized = (url: string) => (wide ? photoSize(url, PLACE_PHOTO_MAX_CHARS, PLACE_PHOTO_MAX_CHARS) : photoSize(url));
  let url = canvas.toDataURL("image/jpeg", wide ? 0.75 : 0.8);
  if (sized(url) === "big" || sized(url) === "too-big") url = canvas.toDataURL("image/jpeg", wide ? 0.55 : 0.6);
  const size = sized(url);
  if (size === "not-jpeg") return { ok: false, message: PHOTO_ERRORS.unreadable };
  if (size === "too-big") return { ok: false, message: PHOTO_ERRORS.tooBig };
  return { ok: true, url, width: canvas.width, height: canvas.height };
}

/**
 * A Feed photo: the whole picture on white (a see-through PNG would turn black in a JPEG), 1280 px on its long side;
 * a picture too detailed to fit at the lowest quality gets one more try at 960 px.
 */
function drawPost(canvas: HTMLCanvasElement, picture: ImageBitmap | HTMLImageElement, width: number, height: number): PhotoResult {
  const context = canvas.getContext("2d");
  if (!context) return { ok: false, message: PHOTO_ERRORS.unreadable };
  let result: PhotoResult = { ok: false, message: PHOTO_ERRORS.tooBig };
  for (const long of POST_LONG_SIDES) {
    const size = postSize(width, height, long);
    canvas.width = size.width;
    canvas.height = size.height;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, size.width, size.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(picture, 0, 0, size.width, size.height);
    let url = "";
    for (const quality of POST_QUALITIES) {
      url = canvas.toDataURL("image/jpeg", quality);
      if (photoSize(url, POST_PHOTO_MAX_CHARS, POST_PHOTO_TARGET_CHARS) !== "big") break;
    }
    const verdict = photoSize(url, POST_PHOTO_MAX_CHARS, POST_PHOTO_TARGET_CHARS);
    if (verdict === "not-jpeg") result = { ok: false, message: PHOTO_ERRORS.unreadable };
    else if (verdict !== "too-big") result = { ok: true, url, ...size };
    if (verdict !== "too-big") break;
  }
  if ("close" in picture) picture.close();
  return result;
}

/** A Feed GIF, byte for byte, so it keeps moving; its size comes from its header. */
async function keepGif(file: File): Promise<PhotoResult> {
  if (file.size > GIF_MAX_BYTES) return { ok: false, message: PHOTO_ERRORS.gifTooBig };
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { ok: false, message: PHOTO_ERRORS.unreadable };
  }
  const size = gifSize(bytes);
  if (!size) return { ok: false, message: PHOTO_ERRORS.unreadable };
  let text = "";
  // In pieces: one String.fromCharCode over 2.5 MB of arguments overflows the stack.
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return { ok: true, url: `data:image/gif;base64,${btoa(text)}`, ...size };
}

/** Decodes a file into something a canvas can draw; throws when the browser cannot read it. */
async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      // Some browsers refuse the options or the format here but read it in an img element.
    }
  }
  const address = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = address;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(address);
  }
}

