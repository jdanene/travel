/**
 * The itinerary's entrance, "smoke off the stamp" (design exception 67; the
 * owner's pick, option 3 of local/itinerary/drama.html). Smoke rolls off the
 * foot of the Trip dates stamp and drifts down on a slant to each line, and
 * each line condenses out of it: from a blurred, slanted haze to clear words.
 * This file holds the motion only; Itinerary.tsx decides when it plays.
 */

/** A line condensing out of the smoke: blurred, slanted and low-left, then clear and in place. */
const CONDENSE: Keyframe[] = [
  { opacity: 0, filter: "blur(14px)", transform: "translate(-22px, 12px) skewX(-26deg) scale(1.06)", easing: "cubic-bezier(.2, .7, .2, 1)" },
  { opacity: 0.75, filter: "blur(5px)", offset: 0.45, easing: "cubic-bezier(.2, .7, .2, 1)" },
  { opacity: 1, filter: "blur(0px)", transform: "none" },
];

/** The timing, in ms, from the stamp's impact: the first line's start, the step between lines, and one line's condensing. */
const LINE = { first: 450, step: 250, condense: 1500 };
/** After the stamp hits, a beat before the smoke leaves, so people see the stamp land first (owner, 7 Dec 2026: "delay … like a half mill so person can see it"). */
const BEAT = 500;
/** The last line starts by `first + spread`, so a long itinerary is fully in about 2.5 s after the impact. */
const LINE_SPREAD = 550;
/** One puff: its delay after the one before it on the same line, its shortest flight, and how much longer it may fly. */
const PUFF = { step: 60, flight: 1100, flightSpread: 300 };
/** Where each of a line's four puffs leaves the stamp and lands on the line, across their widths. */
const PUFF_FROM = [0.2, 0.4, 0.6, 0.8];
const PUFF_TO = [0.15, 0.38, 0.61, 0.84];
/** At most this many lines get puffs, spread across the itinerary, so a long one does not fill the page with smoke. */
const PUFF_LINES = 12;

interface Entrance {
  /** The smoke's layer: positioned, it takes no taps and holds no layout; the puffs go in it. */
  layer: HTMLElement;
  /** The stamp's button, where the smoke rolls off; null brings the lines in without smoke. */
  stamp: HTMLElement | null;
  /** What condenses, in order, one line at a time. Smoke lands on each one that has words. */
  lines: HTMLElement[];
  /** Milliseconds until the stamp hits; 0 starts at once. Until then every line stays unseen. */
  impactIn: number;
}

/**
 * Plays the entrance: half a second after the impact (BEAT; at once when
 * there is no impact to wait for), four puffs per line leave the
 * stamp's foot (20, 40, 60 and 80 % across it, 80 % down) and land on the
 * line (15, 38, 61 and 84 % across it, halfway down), growing from half
 * size to 2.6 times, as clear as .7 a quarter of the way, then gone, in
 * 1.1 to 1.4 s each. Lines condense in 1.5 s from 450 ms after that start,
 * 250 ms apart, closer together when there are many, so every line is in
 * by about 2.5 s. Every line is unseen from the call until its turn.
 * The stamp is measured at the impact, once it has landed. Only transform,
 * opacity and filter move; each animation is cancelled as it ends and each
 * puff removed, so nothing keeps a layer.
 *
 * Inputs: an Entrance (above).
 * Output: a function that stops it at once: the puffs go and the lines
 * stand at rest. Calling it again does nothing.
 * Examples (checked on the emulator):
 *   3 lines, the stamp hits in 150 ms → puffs from 650 ms; lines start at 1100, 1350 and 1600 ms; all in by 3100 ms
 *   20 lines, impactIn 0              → line 20 starts at 1000 ms; puffs on 12 of the lines
 *   stamp null                        → the lines condense; no smoke
 */
export function playSmokeEntrance({ layer, stamp, lines, impactIn }: Entrance): () => void {
  const step = lines.length > 1 ? Math.min(LINE.step, LINE_SPREAD / (lines.length - 1)) : 0;
  const moving: Animation[] = [];
  const puffs: HTMLElement[] = [];
  const start = impactIn > 0 ? impactIn + BEAT : 0;

  const condense = (part: HTMLElement, delay: number) => {
    if (typeof part.animate !== "function") return;
    const motion = part.animate(CONDENSE, { duration: LINE.condense, delay, fill: "backwards" });
    motion.onfinish = () => motion.cancel();
    moving.push(motion);
  };
  lines.forEach((line, index) => condense(line, start + LINE.first + index * step));

  const blowSmoke = () => {
    if (!stamp?.isConnected || !layer.isConnected) return;
    const from = stamp.getBoundingClientRect();
    const origin = layer.getBoundingClientRect();
    if (!from.width || !from.height) return;
    const worded = lines.map((line, index) => ({ line, index })).filter(({ line }) => line.textContent?.trim());
    const every = Math.max(1, worded.length / PUFF_LINES);
    for (let pick = 0; pick < worded.length; pick += every) {
      const { line, index } = worded[Math.floor(pick)];
      const to = line.getBoundingClientRect();
      PUFF_FROM.forEach((across, n) => {
        const start = { x: from.left - origin.left + from.width * across, y: from.top - origin.top + from.height * 0.8 };
        const end = { x: to.left - origin.left + to.width * PUFF_TO[n], y: to.top - origin.top + to.height * 0.5 };
        puffs.push(puff(layer, start, end, index * step + n * PUFF.step, PUFF.flight + Math.random() * PUFF.flightSpread, moving));
      });
    }
  };
  // The smoke leaves a beat after the impact, timed by a clock on the page's animation timeline, not a timer: the stamp's press
  // runs on that timeline too, so a busy first frame delays both alike and the smoke never leaves before the stamp lands.
  if (start > 0 && typeof layer.animate === "function") {
    const clock = layer.animate(null, { duration: start });
    clock.onfinish = blowSmoke;
    moving.push(clock);
  } else blowSmoke();

  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    for (const motion of moving) motion.cancel();
    for (const p of puffs) p.remove();
  };
}

/** One puff of the stamp's smoke, flying from one point of the layer to another, growing and thinning out; it removes itself at the end. */
function puff(layer: HTMLElement, from: { x: number; y: number }, to: { x: number; y: number }, delay: number, duration: number, moving: Animation[]) {
  const p = document.createElement("span");
  p.className = "itin-puff";
  layer.append(p);
  const flight = p.animate(
    [
      { transform: `translate(${from.x}px, ${from.y}px) scale(.5)`, opacity: 0 },
      { opacity: 0.7, offset: 0.25 },
      { transform: `translate(${to.x}px, ${to.y}px) scale(2.6)`, opacity: 0 },
    ],
    { duration, delay, easing: "cubic-bezier(.25, .6, .3, 1)", fill: "both" },
  );
  flight.onfinish = () => {
    flight.cancel();
    p.remove();
  };
  moving.push(flight);
  return p;
}
