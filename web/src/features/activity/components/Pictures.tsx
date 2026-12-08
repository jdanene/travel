import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Icon } from "../../../components/Icon";
import { Sheet } from "../../../components/Sheet";
import { readPicture, type PictureRead } from "../../../lib/media";
import type { PictureRef } from "../../../types/trip";
import { tileShape } from "../lib/pictures";

/** How far below the list's edge a picture starts loading, so it is there as it scrolls in. */
const AHEAD = "240px 0px";

/** What a picture's alt text says: "Photo from KA", "GIF from KA". */
export const pictureName = (picture: PictureRef, author: string) => `${picture.gif ? "GIF" : "Photo"} from ${author}`;

/**
 * Loads one picture once it comes near the list's visible part, never
 * before: a Feed of a hundred photos downloads only the ones scrolled to
 * (design exception 68). A picture this device sent, or read before, comes
 * from lib/media.ts at once.
 *
 * Inputs: the trip, the picture, and the element to watch.
 * Output: the read's result (undefined until it settles) and retry().
 * Examples (checked on the emulator): a photo 40 lines up → no read until the friend scrolls near it
 */
function usePicture(tripId: string, picture: PictureRef, tile: React.RefObject<HTMLElement>) {
  const [result, setResult] = useState<PictureRead | undefined>(undefined);
  const [near, setNear] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    const node = tile.current;
    if (!node || near) return;
    if (typeof IntersectionObserver !== "function") return setNear(true);
    const watch = new IntersectionObserver((seen) => seen.some((entry) => entry.isIntersecting) && setNear(true), { root: node.closest(".feed"), rootMargin: AHEAD });
    watch.observe(node);
    return () => watch.disconnect();
  }, [tile, near]);

  useEffect(() => {
    if (!near) return;
    let live = true;
    setResult(undefined);
    void readPicture(tripId, picture.id).then((read) => live && setResult(read));
    return () => {
      live = false;
    };
  }, [near, tripId, picture.id, tries]);

  return { result, retry: () => setTries((n) => n + 1) };
}

interface PicturesProps {
  tripId: string;
  pictures: PictureRef[];
  /** The poster's name, for "Photo from KA". */
  author: string;
  /** True while the post waits for the server: each tile says "Sending…". */
  sending: boolean;
  /** Opens the full-screen viewer on one picture. */
  onOpen: (index: number) => void;
}

/**
 * A message's own pictures in the Feed (design exception 68), rounded as
 * the GIFs are: one picture keeps its shape, within 1:2 and 2:1 (tileShape),
 * at most 20 rem tall; two sit side by side as squares; three are one wide
 * tile over two squares; four are a square of four, as the GIF panel's
 * tiles sit. Each tile's size is known before its picture loads, so the
 * list never jumps.
 *
 * A tap opens the picture full screen. A GIF moves in the list, unless the
 * phone asks for reduced motion: then it shows its first frame, with a play
 * button that starts it. A picture that did not load says so quietly, with
 * "Try again". While the post sends, each tile says "Sending…".
 *
 * Inputs: the trip, the pictures, the poster's name, whether it sends, and what a tap opens.
 * Output: the grid.
 * Examples (checked on the emulator at 390 px and 1650 px):
 *   one 1280 x 960 photo  → one tile of 4:3, up to 20 rem wide
 *   two photos and a GIF  → the GIF moving in the second row
 *   the database stopped  → "Picture didn't load" and "Try again" in the tile's place
 */
export function Pictures({ tripId, pictures, author, sending, onOpen }: PicturesProps) {
  const one = pictures.length === 1;
  return (
    <div className={`pics n${pictures.length}`} style={one ? { ["--shape" as string]: String(tileShape(pictures[0].w, pictures[0].h)) } : undefined}>
      {pictures.map((picture, index) => (
        <Tile key={picture.id} tripId={tripId} picture={picture} name={pictureName(picture, author)} sending={sending} onOpen={() => onOpen(index)} />
      ))}
    </div>
  );
}

/**
 * One picture's tile: grey in its own shape until the picture loads, then
 * the picture as a button that opens it full screen, with its chips.
 * Inputs: the trip, the picture, its alt text, whether its post sends, and what a tap opens.
 * Output: the tile.
 * Examples (checked on the emulator): a GIF with reduced motion → its first frame and "GIF" to play it
 */
function Tile({ tripId, picture, name, sending, onOpen }: { tripId: string; picture: PictureRef; name: string; sending: boolean; onOpen: () => void }) {
  const tile = useRef<HTMLDivElement>(null);
  const { result, retry } = usePicture(tripId, picture, tile);
  const calm = useReducedMotion();
  const [playing, setPlaying] = useState(false);
  const still = picture.gif && calm && !playing;

  return (
    <div ref={tile} className={`pic${result?.ok === false ? " missing" : ""}`}>
      {result?.ok === false ? (
        <p className="pic-miss">
          Picture didn't load
          <button type="button" onClick={retry}>
            Try again
          </button>
        </p>
      ) : (
        <button type="button" className="pic-open" onClick={onOpen} disabled={!result} aria-label={name}>
          {result?.ok && (still ? <FirstFrame url={result.url} /> : <img src={result.url} alt="" width={picture.w} height={picture.h} decoding="async" />)}
        </button>
      )}
      {result?.ok && still && (
        <button type="button" className="pic-play" aria-label={`Play ${name}`} onClick={() => setPlaying(true)}>
          <Icon name="play" size={16} />
          GIF
        </button>
      )}
      {result?.ok && picture.gif && !still && !sending && <span className="pic-badge">GIF</span>}
      {sending && <span className="pic-sending">Sending…</span>}
    </div>
  );
}

/** A GIF's first frame, drawn once into a canvas, for a phone that asks for reduced motion. */
function FirstFrame({ url }: { url: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      const node = canvas.current;
      if (!node) return;
      node.width = image.naturalWidth;
      node.height = image.naturalHeight;
      node.getContext("2d")?.drawImage(image, 0, 0);
    };
    image.src = url;
  }, [url]);
  return <canvas ref={canvas} aria-hidden="true" />;
}

/** True while the phone asks for reduced motion; follows a change made with the page open. */
function useReducedMotion(): boolean {
  const query = "(prefers-reduced-motion: reduce)";
  const [calm, setCalm] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const list = window.matchMedia?.(query);
    if (!list) return;
    const change = () => setCalm(list.matches);
    list.addEventListener("change", change);
    return () => list.removeEventListener("change", change);
  }, []);
  return calm;
}

/** How far a drag goes before it counts: down closes the viewer, sideways moves to the next picture. */
const CLOSE_DRAG = 90;
const TURN_DRAG = 60;

interface ViewerProps {
  tripId: string;
  /** The line's pictures and the one first shown; null while closed. */
  open: { pictures: PictureRef[]; index: number; author: string } | null;
  onClose: () => void;
}

/**
 * A picture full screen, on black, whole (design exception 68). It is the
 * app's Sheet with no title row and no close button: a tap on the black
 * around the picture, Escape, or a drag down closes it. A line with more
 * than one picture shows "2 of 3" and moves on with a sideways drag, the
 * arrows on the sides, or the Left and Right keys. Saving is the browser's
 * own: a long press on a phone, a right click on a computer.
 *
 * Inputs: the trip, the line's pictures with the one to show, and what closing does.
 * Output: the viewer, or nothing while closed.
 * Examples (checked on the emulator at 390 px and 1650 px):
 *   tap KA's photo           → the photo on black, whole; a tap on the black → closed
 *   three pictures, swipe left → "2 of 3", the second picture
 *   drag the picture down 100 px → closed
 */
export function PictureViewer({ tripId, open, onClose }: ViewerProps) {
  const [index, setIndex] = useState(0);
  const [url, setUrl] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const count = open?.pictures.length ?? 0;
  const picture = open?.pictures[Math.min(index, count - 1)];

  useEffect(() => setIndex(open?.index ?? 0), [open]);
  useEffect(() => {
    if (!picture) return;
    let live = true;
    setUrl(null);
    void readPicture(tripId, picture.id).then((read) => live && setUrl(read.ok ? read.url : null));
    return () => {
      live = false;
    };
  }, [tripId, picture]);

  const turn = (by: number) => setIndex((at) => (at + by + count) % count);

  useEffect(() => {
    if (!open || count < 2) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") turn(1);
      if (event.key === "ArrowLeft") turn(-1);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });

  const down = (event: PointerEvent) => {
    if ((event.target as Element).closest("button")) return;
    start.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
  };
  const move = (event: PointerEvent) => {
    const from = start.current;
    if (!from || from.id !== event.pointerId) return;
    setDrag({ x: event.clientX - from.x, y: event.clientY - from.y });
  };
  const up = (event: PointerEvent) => {
    const from = start.current;
    start.current = null;
    if (!from) return;
    const moved = drag ?? { x: 0, y: 0 };
    setDrag(null);
    if (moved.y > CLOSE_DRAG && moved.y > Math.abs(moved.x)) return onClose();
    if (count > 1 && Math.abs(moved.x) > TURN_DRAG && Math.abs(moved.x) > Math.abs(moved.y)) return turn(moved.x < 0 ? 1 : -1);
    // A tap (no drag) on the black around the picture closes it; a tap on the picture does nothing.
    if (Math.hypot(moved.x, moved.y) < 8 && !(event.target as Element).closest("img")) onClose();
  };

  const name = picture && open ? pictureName(picture, open.author) : "Photo";
  return (
    <Sheet open={open !== null} title={name} titleHidden onClose={onClose}>
      <div className="pv" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => ((start.current = null), setDrag(null))}>
        {url && picture ? (
          <img
            src={url}
            alt={name}
            width={picture.w}
            height={picture.h}
            draggable={false}
            style={drag ? { transform: `translate(${count > 1 && Math.abs(drag.x) > Math.abs(drag.y) ? drag.x : 0}px, ${Math.max(0, drag.y)}px)`, transition: "none" } : undefined}
          />
        ) : (
          <span className="pv-wait" aria-hidden="true" />
        )}
        {count > 1 && (
          <>
            <p className="pv-count" aria-live="polite">
              {index + 1} of {count}
            </p>
            <button type="button" className="pv-turn back" aria-label="Previous picture" onClick={() => turn(-1)}>
              <Icon name="back" />
            </button>
            <button type="button" className="pv-turn next" aria-label="Next picture" onClick={() => turn(1)}>
              <Icon name="chev" />
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}
