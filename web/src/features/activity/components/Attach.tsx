import { useCallback, useEffect, useRef, useState, type ChangeEvent, type MouseEvent, type RefObject } from "react";
import { Icon } from "../../../components/Icon";
import { makePhoto } from "../../../lib/makePhoto";
import { carried, MAX_PICTURES, room } from "../lib/pictures";

/** A picture waiting in the message bar: still being read, or ready as the data URL the Feed will keep. */
export type Staged = { key: number; reading: true } | { key: number; reading: false; url: string; width: number; height: number; gif: boolean };

/** A picture ready to send: its data URL and its size. */
export type Ready = Extract<Staged, { reading: false }>;

/** The line under the bar when a fifth picture is picked, pasted or dropped. */
export const TRAY_FULL = `Up to ${MAX_PICTURES} pictures in one message.`;

/**
 * The pictures waiting in the message bar (design exception 68): the
 * friend's own photos and GIFs, read and shrunk on the phone as they are
 * picked, pasted or dropped (lib/makePhoto.ts, the same code as the profile
 * photo), up to four. A file it cannot use is left out, with the reason as
 * the line under the bar; the others still come in. Images take the free
 * places first, so a dropped .pdf never keeps out a photo dropped with it.
 *
 * Inputs: none.
 * Output: { staged, ready, busy, error, add, drop, take, refuseMore, clearError }:
 *   staged — every picture in the bar, in the order picked;
 *   ready — those read, or null while any is still being read;
 *   add(files) — reads the files; drop(key) — takes one out;
 *   take() — hands over the ready pictures and empties the bar;
 *   refuseMore() — says the bar is full.
 * Examples (checked on the emulator at 390 px):
 *   pick two photos    → two tiles, each grey for a moment, then the photo
 *   pick a .pdf        → no tile; "That file is not a photo. Pick another."
 *   holding 3, pick 2  → one more tile; "Up to 4 pictures in one message."
 */
export function useTray() {
  const [staged, setStaged] = useState<Staged[]>([]);
  const [error, setError] = useState<string | null>(null);
  const next = useRef(0);
  // How many the bar holds, read inside add() before React has drawn the last pick.
  const count = useRef(0);
  count.current = staged.length;

  const add = useCallback(async (files: File[]) => {
    const image = (file: File) => file.type.startsWith("image/");
    const { take, left } = room(count.current, [...files.filter(image), ...files.filter((file) => !image(file))]);
    setError(left ? TRAY_FULL : null);
    const keys = take.map(() => next.current++);
    count.current += take.length;
    setStaged((old) => [...old, ...keys.map((key): Staged => ({ key, reading: true }))]);
    await Promise.all(
      take.map(async (file, index) => {
        const result = await makePhoto(file, "post");
        const key = keys[index];
        if (!result.ok) setError(result.message);
        setStaged((old) =>
          result.ok
            ? old.map((item) => (item.key === key ? { key, reading: false, url: result.url, width: result.width, height: result.height, gif: result.url.startsWith("data:image/gif") } : item))
            : old.filter((item) => item.key !== key),
        );
      }),
    );
  }, []);

  const drop = useCallback((key: number) => {
    setStaged((old) => old.filter((item) => item.key !== key));
    setError(null);
  }, []);

  const take = useCallback((): Ready[] => {
    const ready = staged.filter((item): item is Ready => !item.reading);
    setStaged([]);
    return ready;
  }, [staged]);

  const busy = staged.some((item) => item.reading);
  const refuseMore = useCallback(() => setError(TRAY_FULL), []);
  return { staged, ready: busy ? null : (staged as Ready[]), busy, error, add, drop, take, refuseMore, clearError: () => setError(null) };
}

/**
 * The bar's "Add photos" button: the app's photo icon over the real file
 * input, so a keyboard and a screen reader reach the input itself (as the
 * profile photo's field does). On an iPhone it offers the photo library
 * and the camera. With four pictures waiting it opens nothing and says why.
 *
 * Inputs: whether the bar is full, what the picked files do, and what a tap on a full bar does.
 * Output: the button.
 * Examples (checked on the emulator at 390 px): a tap → the system's file picker for images, several at once
 */
export function AttachButton({ full, onPick, onFull }: { full: boolean; onPick: (files: File[]) => void; onFull: () => void }) {
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    if (files.length) onPick(files);
  };
  const refuse = (event: MouseEvent<HTMLInputElement>) => {
    if (!full) return;
    event.preventDefault();
    onFull();
  };
  return (
    <label className="msg-icon msg-attach" title="Add photos">
      <input type="file" accept="image/*" multiple className="msg-attach-input" aria-label="Add photos" onChange={pick} onClick={refuse} />
      <Icon name="photo" size={22} />
    </label>
  );
}

/**
 * The pictures waiting over the bar, in the order picked, each with an ×
 * that takes it out. A picture still being read is a grey tile; a GIF says
 * "GIF" in its corner.
 *
 * Inputs: the staged pictures and what × does.
 * Output: the row, or nothing when no picture waits.
 * Examples (checked on the emulator at 390 px): two photos → two 72 px tiles; × on the first → one tile
 */
export function Tray({ staged, onDrop }: { staged: Staged[]; onDrop: (key: number) => void }) {
  if (staged.length === 0) return null;
  return (
    <ul className="msg-tray" aria-label="Pictures to send">
      {staged.map((item, index) => (
        <li key={item.key} className={`msg-tray-item${item.reading ? " reading" : ""}`}>
          {item.reading ? (
            <span className="msg-tray-wait" role="img" aria-label={`Picture ${index + 1}, getting it ready`} />
          ) : (
            <>
              <img src={item.url} alt={`Picture ${index + 1}${item.gif ? ", a GIF" : ""}`} />
              {item.gif && <span className="pic-badge">GIF</span>}
            </>
          )}
          <button type="button" className="msg-tray-off" aria-label={`Remove picture ${index + 1}`} onClick={() => onDrop(item.key)}>
            <Icon name="close" size={14} />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** With no dragover for this long, the drag has gone without a word (it ended outside the window), and the target goes. */
const LOST_DRAG_MS = 1000;

/** What a drop onto the chat does: files go to the tray; a picture with no file gets the line that says why. */
export interface DropActions {
  onFiles: (files: File[]) => void;
  onWebPicture: () => void;
}

/**
 * Photos dropped anywhere on the chat (design exception 68): a drag that
 * carries files over the zone (the Feed's card) shows the drop target, and
 * a drop hands the files to onFiles. A picture dragged from another tab
 * that arrives as an address, not a file, calls onWebPicture; nothing is
 * fetched. Dragged words and links are left alone: no target, and a field
 * takes them as it always has.
 *
 * While the chat is on screen, a file dropped anywhere else on the page
 * opens nothing (the browser would leave the trip for the file); a file
 * input outside the chat, and any drop another part of the page handles,
 * keep their own drop.
 *
 * The target stays up as the pointer crosses the messages, the bar and the
 * fields, and goes on a drop, when the pointer leaves the chat or the
 * window, on Escape, and LOST_DRAG_MS after the browser stops reporting the
 * drag (one that ended outside the window).
 *
 * Inputs: zone — the element that takes drops; actions — what a drop does (the latest ones are used).
 * Output: true while a drag with files is over the zone.
 * Examples (checked in Chrome on the emulator, with synthetic drag events):
 *   two photos dragged over the messages, then dropped → true, then false; onFiles([a.jpg, b.jpg])
 *   a link dragged over the bar                         → false throughout; the field takes the address
 *   a photo dropped on the page's heading, outside      → false; no onFiles; the page stays
 */
export function useFileDrop(zone: RefObject<HTMLElement>, actions: DropActions): boolean {
  const [over, setOver] = useState(false);
  const latest = useRef(actions);
  latest.current = actions;

  useEffect(() => {
    // Elements entered less elements left: 0 once the drag has left the window.
    let depth = 0;
    let lost = 0;
    const clear = () => {
      depth = 0;
      window.clearTimeout(lost);
      setOver(false);
    };
    const types = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []);
    const inZone = (target: EventTarget | null) => target instanceof Node && !!zone.current?.contains(target);
    const element = (target: EventTarget | null) => (target instanceof Element ? target : target instanceof Node ? target.parentElement : null);
    const fileInput = (target: EventTarget | null) => !!element(target)?.closest('input[type="file"]');
    const typedInto = (target: EventTarget | null) => {
      const at = element(target);
      return !!at && (at.closest("textarea, input") !== null || (at instanceof HTMLElement && at.isContentEditable));
    };

    const enter = (event: DragEvent) => {
      if (!types(event).includes("Files")) return;
      depth += 1;
      setOver(inZone(event.target));
      if (inZone(event.target)) event.preventDefault();
    };
    const hover = (event: DragEvent) => {
      const inside = inZone(event.target);
      if (types(event).includes("Files")) {
        window.clearTimeout(lost);
        lost = window.setTimeout(clear, LOST_DRAG_MS);
        setOver(inside);
        if (!inside && (event.defaultPrevented || fileInput(event.target))) return;
        event.preventDefault();
        event.dataTransfer!.dropEffect = inside ? "copy" : "none";
      } else if (inside && types(event).includes("text/uri-list") && !typedInto(event.target)) {
        // Perhaps a picture from another tab, sent as its address: let it drop, so the line can say what to do.
        event.preventDefault();
        event.dataTransfer!.dropEffect = "copy";
      }
    };
    const leave = () => {
      if (depth === 0) return;
      depth -= 1;
      if (depth === 0) clear();
    };
    const land = (event: DragEvent) => {
      const files = types(event).includes("Files");
      clear();
      if (!inZone(event.target)) {
        if (files && !event.defaultPrevented && !fileInput(event.target)) event.preventDefault();
        return;
      }
      const brought = carried(event.dataTransfer!);
      if (brought.files.length > 0) latest.current.onFiles(brought.files);
      else if (brought.webPicture) latest.current.onWebPicture();
      else if (!files && typedInto(event.target)) return; // words or a link into a field: the field takes them
      event.preventDefault();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && depth > 0) clear();
    };

    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", hover);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", land);
    window.addEventListener("dragend", clear);
    window.addEventListener("keydown", escape);
    return () => {
      window.clearTimeout(lost);
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", hover);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", land);
      window.removeEventListener("dragend", clear);
      window.removeEventListener("keydown", escape);
    };
  }, [zone]);

  return over;
}

/**
 * The drop target over the whole chat while photos are dragged onto it: a
 * dashed well on the page's dark, the photo icon, and "Drop to add photos".
 * When the drop would be refused it says why instead, before the drop. The
 * pointer passes through it, so the drag still reads the chat beneath.
 *
 * Inputs: refusal — the reason a drop would add nothing ("Pictures can't go with a reply."), or null.
 * Output: the target, for useFileDrop's zone.
 * Examples (checked on the emulator at 1650 px and 390 px):
 *   null                                 → "Drop to add photos", "Up to 4 in one message"
 *   "Up to 4 pictures in one message."   → that line alone, under the icon
 */
export function DropTarget({ refusal }: { refusal: string | null }) {
  return (
    <div className="feed-drop" aria-hidden="true">
      <Icon name="photo" size={28} />
      <b>{refusal ?? "Drop to add photos"}</b>
      {!refusal && <span>Up to {MAX_PICTURES} in one message</span>}
    </div>
  );
}
