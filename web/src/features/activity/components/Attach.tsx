import { useCallback, useRef, useState, type ChangeEvent, type MouseEvent } from "react";
import { Icon } from "../../../components/Icon";
import { makePhoto } from "../../../lib/makePhoto";
import { MAX_PICTURES, room } from "../lib/pictures";

/** A picture waiting in the message bar: still being read, or ready as the data URL the Feed will keep. */
export type Staged = { key: number; reading: true } | { key: number; reading: false; url: string; width: number; height: number; gif: boolean };

/** A picture ready to send: its data URL and its size. */
export type Ready = Extract<Staged, { reading: false }>;

/** The line under the bar when a fifth picture is picked. */
const FULL = `Up to ${MAX_PICTURES} pictures in one message.`;

/**
 * The pictures waiting in the message bar (design exception 68): the
 * friend's own photos and GIFs, read and shrunk on the phone as they are
 * picked (lib/makePhoto.ts, the same code as the profile photo), up to
 * four. A file it cannot use is left out, with the reason as the line under
 * the bar; the others still come in.
 *
 * Inputs: none.
 * Output: { staged, ready, busy, error, add, drop, take, refuseMore, clearError }:
 *   staged — every picture in the bar, in the order picked;
 *   ready — those read, or null while any is still being read;
 *   add(files) — reads the picked files; drop(key) — takes one out;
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
    const { take, left } = room(count.current, files);
    setError(left ? FULL : null);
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
  const refuseMore = useCallback(() => setError(FULL), []);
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
