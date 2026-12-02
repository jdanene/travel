import { useCallback, useEffect, useRef } from "react";

/** The burst's length in milliseconds. */
const LENGTH = 1500;

/** The pieces' colours: the app's accent, the hype yellow and pink, and the page's ink. */
const COLOURS = ["#ffd23d", "#ff3cac", "#000000", "#ffd23d", "#ff3cac"];

/** Where a burst starts, in window pixels (a tap's clientX and clientY, or the middle of an element). */
export interface Origin {
  x: number;
  y: number;
}

/**
 * One short burst of confetti: when a friend's "I'm in" saves, and when the
 * trip's dates are seen or tapped. It draws on a canvas laid over the page
 * for about 1.5 s and removes it; the canvas takes no taps, so the page
 * stays usable while it falls. Under prefers-reduced-motion it does nothing.
 *
 * Inputs: origin — where the pieces fly up from; by default a little above
 * the middle of the window, where the home page opens after the reply.
 * Output: none; the canvas is gone after the burst.
 * Examples (checked in Chrome at 375 px and 1650 px):
 *   RB taps "I'm in" and it saves → about 90 pieces fly up and fall; gone after 1.5 s
 *   a tap on the Trip dates pill  → the pieces fly up from under the finger
 *   reduced motion                 → nothing moves
 */
export function burst(origin?: Origin): void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:1000";
  document.body.append(canvas);
  context.scale(ratio, ratio);

  const from = origin ?? { x: width / 2, y: height * 0.35 };
  const pieces = Array.from({ length: 90 }, (_, k) => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
    const speed = 7 + Math.random() * 9;
    return {
      x: from.x,
      y: from.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 5 + Math.random() * 5,
      spin: Math.random() * Math.PI,
      turn: (Math.random() - 0.5) * 0.4,
      colour: COLOURS[k % COLOURS.length],
    };
  });

  const start = performance.now();
  let last = start;
  const frame = (now: number) => {
    const elapsed = now - start;
    const step = Math.min((now - last) / 16.7, 3);
    last = now;
    context.clearRect(0, 0, width, height);
    context.globalAlpha = Math.max(0, 1 - Math.max(0, elapsed - LENGTH * 0.6) / (LENGTH * 0.4));
    for (const piece of pieces) {
      piece.vy += 0.35 * step;
      piece.vx *= 0.985;
      piece.x += piece.vx * step;
      piece.y += piece.vy * step;
      piece.spin += piece.turn * step;
      context.save();
      context.translate(piece.x, piece.y);
      context.rotate(piece.spin);
      context.fillStyle = piece.colour;
      context.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
      context.restore();
    }
    if (elapsed < LENGTH) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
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

/** The first sights this page has celebrated already, for a browser that keeps no storage (a private window). */
const seenHere = new Set<string>();

/**
 * The storage key that remembers, on one device, that a moment was
 * celebrated: the moment's kind, then its id and the time it was made, so
 * the same moment made again (dates confirmed anew) celebrates again.
 *
 * Inputs: kind — what is celebrated ("dates"); id — which one; at — when it
 * was made, in ms.
 * Output: the localStorage key.
 * Examples (tested through confirmedDates, features/dates/lib/dates.test.ts):
 *   ("dates", "o1", 5)  → "travel.seen.dates.o1.5"
 *   ("dates", "o1", 9)  → a new key: the same dates confirmed again celebrate again
 */
export function seenKey(kind: string, id: string, at: number): string {
  return `travel.seen.${kind}.${id}.${at}`;
}

function seenBefore(key: string): boolean {
  if (seenHere.has(key)) return true;
  try {
    return window.localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

function markSeen(key: string): void {
  seenHere.add(key);
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    /* Private mode or full storage: this page remembers, a reload may celebrate again. */
  }
}

/**
 * Celebrates a moment the first time this device shows it: once an element
 * given the returned ref is at least half on screen, confetti bursts from
 * its middle, and the key is remembered on the device, so a reload or a
 * second element with the same key does not burst again. A page in the
 * background bursts once it is looked at. Under reduced motion nothing
 * falls, and the moment still counts as seen.
 *
 * Inputs: key — from seenKey(), or null while there is nothing to celebrate;
 * notBefore — a performance.now() time the burst waits for, so it can land
 * with the element's own entrance (0: at once).
 * Output: a ref for the element that shows the moment; several elements
 * may share one key.
 * Examples (checked in Chrome at 390 px):
 *   dates confirmed, the Trip dates pill comes into view → one burst from it
 *   reload                                                  → nothing
 *   confirmed again, other dates                            → one burst
 *   the pill's bounce lands at 1.45 s → the burst waits until then
 */
export function useFirstSight<T extends Element>(key: string | null, notBefore = 0): (element: T | null) => void {
  const observer = useRef<IntersectionObserver | null>(null);
  const latest = useRef(key);
  latest.current = key;
  const wait = useRef(notBefore);
  wait.current = notBefore;
  const element = useRef<T | null>(null);

  const watch = useCallback(() => {
    observer.current?.disconnect();
    observer.current = null;
    const target = element.current;
    if (!target || !latest.current || seenBefore(latest.current) || typeof IntersectionObserver === "undefined") return;
    observer.current = new IntersectionObserver(
      (entries) => {
        const now = latest.current;
        const entry = entries.find((one) => one.isIntersecting);
        if (!entry || !now) return;
        observer.current?.disconnect();
        observer.current = null;
        if (seenBefore(now)) return;
        markSeen(now);
        const pop = () => {
          const left = wait.current - performance.now();
          if (left <= 0) return burst(middleOf(entry.target));
          window.setTimeout(() => entry.target.isConnected && burst(middleOf(entry.target)), left);
        };
        // A page in a background tab draws no frames: the burst waits until the page is looked at.
        if (document.visibilityState !== "hidden") return pop();
        const shown = () => {
          if (document.visibilityState === "hidden") return;
          document.removeEventListener("visibilitychange", shown);
          if (entry.target.isConnected) pop();
        };
        document.addEventListener("visibilitychange", shown);
      },
      { threshold: 0.5 },
    );
    observer.current.observe(target);
  }, []);

  useEffect(() => {
    watch();
    return () => observer.current?.disconnect();
  }, [key, watch]);

  return useCallback(
    (node: T | null) => {
      element.current = node;
      watch();
    },
    [watch],
  );
}
