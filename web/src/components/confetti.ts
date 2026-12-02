/** The burst's length in milliseconds. */
const LENGTH = 1400;

/** How many pieces one burst throws. */
const PIECES = 60;

/** The points of each piece's path, as fractions of the burst: denser early, where it turns fastest. */
const STOPS = [0, 0.08, 0.18, 0.3, 0.44, 0.6, 0.78, 1];

/** The pieces' colours: the app's accent, the hype yellow and pink, and the page's ink. */
const COLOURS = ["#ffd23d", "#ff3cac", "#000000", "#ffd23d", "#ff3cac"];

/** Where a burst starts, in window pixels (a tap's clientX and clientY, or the middle of an element). */
export interface Origin {
  x: number;
  y: number;
}

/** How many sets of pieces stand ready: two, so a second burst can start while the first still falls. */
const SETS = 2;

/**
 * One piece's path from where the burst starts: it flies up and out, slows, turns and falls, as it did on the old
 * canvas (per 60 Hz frame: gravity 0.35 px, drag 1.5 %), sampled at STOPS as keyframes, fading over the last 40 %.
 */
function path(): Keyframe[] {
  const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
  const speed = 7 + Math.random() * 9;
  const turn = (Math.random() - 0.5) * 0.4;
  let [x, y, vx, vy, spin] = [0, 0, Math.cos(angle) * speed, Math.sin(angle) * speed, Math.random() * Math.PI];
  const frames = Math.round(LENGTH / 16.7);
  const at = new Map(STOPS.map((stop) => [Math.round(stop * frames), stop]));
  const keyframes: Keyframe[] = [];
  for (let frame = 0; frame <= frames; frame += 1) {
    const stop = at.get(frame);
    if (stop !== undefined)
      keyframes.push({
        offset: stop,
        transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${spin.toFixed(2)}rad)`,
        opacity: stop <= 0.6 ? 1 : Number((1 - (stop - 0.6) / 0.4).toFixed(2)),
      });
    vy += 0.35;
    vx *= 0.985;
    x += vx;
    y += vy;
    spin += turn;
  }
  return keyframes;
}

/** A set of pieces, built once: a box set at the burst's origin, and each piece's animation, ready to play. */
interface PieceSet {
  box: HTMLDivElement;
  moves: Animation[];
}

/** The one layer every burst draws in: fixed over the page, takes no taps, hidden between bursts. */
let layer: HTMLDivElement | null = null;
const sets: PieceSet[] = [];
let nextSet = 0;
let falling = 0;

/**
 * Builds the confetti ahead of time, so a burst only starts animations that
 * are ready and the frame it starts in stays short: one hidden layer over
 * the page, and two sets of 60 pieces with their paths and animations. It
 * runs once; later calls do nothing. The Trip dates pill calls it when the
 * browser is idle after it mounts; burst() calls it too, in case nothing
 * did. A browser without element animations, or a device asking for
 * reduced motion, gets nothing.
 *
 * Inputs: none.
 * Output: none; the layer is in the page, hidden.
 * Examples (build and tests only, not yet checked on screen):
 *   the pill mounts, the browser goes idle → 120 hidden pieces in one layer, their animations built
 *   called again                           → nothing
 */
export function prepareConfetti(): void {
  if (layer || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (typeof Element.prototype.animate !== "function" || typeof KeyframeEffect === "undefined") return;
  layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:1000;overflow:hidden;contain:strict;visibility:hidden";
  for (let n = 0; n < SETS; n += 1) {
    const box = document.createElement("div");
    box.style.cssText = "position:absolute;left:0;top:0";
    const moves: Animation[] = [];
    for (let k = 0; k < PIECES; k += 1) {
      const size = 5 + Math.random() * 5;
      const piece = document.createElement("div");
      piece.style.cssText = `position:absolute;left:0;top:0;opacity:0;width:${size.toFixed(1)}px;height:${(size / 2).toFixed(1)}px;margin:${(-size / 4).toFixed(1)}px 0 0 ${(-size / 2).toFixed(1)}px;background:${COLOURS[k % COLOURS.length]}`;
      box.append(piece);
      moves.push(new Animation(new KeyframeEffect(piece, path(), { duration: LENGTH, easing: "linear", fill: "forwards" }), document.timeline));
    }
    layer.append(box);
    sets.push({ box, moves });
  }
  document.body.append(layer);
}

/**
 * One short burst of confetti: when a friend's "I'm in" saves, and when the
 * trip's dates open or are tapped. About 60 small pieces fly up from the
 * origin and fall for about 1.4 s. The pieces are built ahead of time
 * (prepareConfetti), so a burst only moves one box to the origin and
 * starts animations that are ready: no element is made and nothing on the
 * page is measured. The browser's compositor moves the pieces (transform
 * and opacity only), so the burst stays smooth while the page is busy
 * loading photos and video. Each burst takes the next of two sets, turned
 * left or right at random, so a burst during another starts the older set
 * over. The layer takes no taps and is hidden between bursts. Under
 * prefers-reduced-motion it does nothing.
 *
 * Inputs: origin — where the pieces fly up from; by default a little above
 * the middle of the window, where the home page opens after the reply.
 * Output: none; the pieces are faded out after the burst.
 * Examples (build and tests only, not yet checked on screen):
 *   RB taps "I'm in" and it saves → about 60 pieces fly up and fall; gone after 1.4 s
 *   a tap on the Trip dates pill  → the pieces fly up from under the finger
 *   two taps in a row             → two bursts at once; a third starts the first set over
 *   reduced motion                → nothing moves
 */
export function burst(origin?: Origin): void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  prepareConfetti();
  if (!layer || sets.length === 0) return;
  if (!layer.isConnected) document.body.append(layer);
  const from = origin ?? { x: window.innerWidth / 2, y: window.innerHeight * 0.35 };
  const set = sets[nextSet];
  nextSet = (nextSet + 1) % sets.length;
  set.box.style.transform = `translate3d(${from.x}px, ${from.y}px, 0) scaleX(${Math.random() < 0.5 ? -1 : 1})`;
  layer.style.visibility = "visible";
  layer.style.willChange = "transform";
  for (const move of set.moves) {
    move.cancel();
    move.play();
  }
  // The layer hides again, and gives back its layer, once every burst started has fallen.
  falling += 1;
  window.setTimeout(() => {
    falling -= 1;
    if (falling > 0 || !layer) return;
    layer.style.visibility = "hidden";
    layer.style.willChange = "auto";
  }, LENGTH + 50);
}

/**
 * The middle of an element, as a burst's origin.
 * Inputs: element — on the page.
 * Output: its centre in window pixels.
 * Examples (checked in Chrome): a 300 × 100 card at (20, 200) → { x: 170, y: 250 }
 */
export function middleOf(element: Element): Origin {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}
