import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { buzz } from "../lib/buzz";
import { covered, onShown } from "../lib/shown";
import { burst, middleOf, prepareConfetti } from "./confetti";
import { stampWords } from "./flyerWords";
import "./TripDatesStamp.css";

/**
 * The stamp coming down, in ms (the owner's demo "1 · Hot iron"). On a page that opens in sight it waits `beat` once it
 * may play, so people see it happen; the splash's lift and a tap play it at once (exception 64). It comes down hot for `press` and hits at its end: the title above it
 * jolts for `jolt`, confetti bursts from it, and the mark cools from a warm glow to white over `cool`. Smoke wisps
 * rise from `smokeAt`, `smokeStep` apart, each for `smoke`. TripDatesStamp.css reads these as custom properties
 * (--tds-*), so the entrance is this constant and one block of CSS.
 */
const ENTRANCE = { beat: 500, press: 150, jolt: 260, cool: 1300, smokeAt: 180, smokeStep: 140, smoke: 1400 };

/** The smoke wisps: how far each drifts sideways as it rises, in px, left to right across the mark. */
const SMOKE_DRIFT = [-18, 6, 26, -6];

/** When the last of it ends: the mark cooled, and the last wisp gone. */
const END = Math.max(
  ENTRANCE.press + Math.max(ENTRANCE.jolt, ENTRANCE.cool),
  ENTRANCE.smokeAt + (SMOKE_DRIFT.length - 1) * ENTRANCE.smokeStep + ENTRANCE.smoke,
);

/** How long the opening waits for the page's fonts at most, so the stamp never waits on photos or video. */
const FONTS_CAP_MS = 300;

/** The title's jolt on impact: down 5 px and back, easing out between stops as in the demo. Only the title block moves. */
const JOLT: Keyframe[] = [
  { transform: "translateY(0)", easing: "ease-out" },
  { transform: "translateY(5px) scale(.99)", offset: 0.25, easing: "ease-out" },
  { transform: "translateY(-2px)", offset: 0.55, easing: "ease-out" },
  { transform: "translateY(0)" },
];

/** Whether this page load has played the opening stamp: it plays once per opening of the page. */
let playedThisVisit = false;

/** The page's fonts are ready, or FONTS_CAP_MS has gone by. Never the window's load: photos and video can take seconds. */
function fontsReady(): Promise<void> {
  return Promise.race([
    (document.fonts?.ready ?? Promise.resolve()).then(() => undefined),
    new Promise<void>((done) => window.setTimeout(done, FONTS_CAP_MS)),
  ]);
}

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The confirmed dates as the flyer shows them; the caller reads them from the trip. */
export interface TripDates {
  from: string;
  to: string;
}

/**
 * The trip's confirmed dates, as a rubber stamp under the trip's title
 * (design exception 61, the owner's demo F): the range in white capitals
 * in a double border, tilted, with rough uneven ink and a faint singe
 * round it, and the nights and weeks small under it. It celebrates and
 * does nothing else. It lands like a hot iron (the owner's demo "1 · Hot
 * iron"): it comes down from big and faint to its place in 150 ms,
 * glowing warm; on impact the title above it jolts and confetti bursts
 * from it, four wisps of smoke rise from it, and it cools to white over
 * 1.3 s. It plays every time the trip page opens. Under the splash the
 * page is drawn before the tap, so it comes down the moment the splash
 * lifts, with no wait (lib/shown.ts, exception 64), and again at each
 * later lift (Back to the splash, then its button). A page that opens in
 * sight, such as a shared page, waits for the fonts (300 ms at most) and
 * the stamp on screen, then a 500 ms beat, so people see it happen. Until
 * then the stamp keeps its place, unseen, so nothing moves and nothing flashes. Every tap plays it again at once,
 * with the 12 ms buzz and the press, the confetti from under the finger at
 * impact; a tap while it runs starts it over, with one burst for that tap.
 * Screen readers hear the whole range at once. Under reduced motion it
 * shows from the start, white, with no motion, no smoke and no confetti.
 * The home page, the invitation and the shared pages all draw it the same
 * way, and so does the page's first paint (app/firstPaint.ts), unseen like
 * the opening's first state, so the opening still brings it down.
 *
 * Inputs: dates — the confirmed range.
 * Output: one button, heard as "Trip dates, Mon 15 Feb to Mon 15 Mar",
 * described by its length. A long range wraps to two lines in the stamp.
 * Examples (build and tests only, not yet checked on screen):
 *   15 Feb – 15 Mar 2027      → "MON 15 FEB – MON 15 MAR", "28 NIGHTS · 4 WEEKS"
 *   28 Dec 2026 – 3 Jan 2027  → "MON 28 DEC 2026 – SUN 3 JAN 2027" on two lines, inside a 390 px phone
 *   under the splash          → it keeps its place, unseen; "OPEN THE TRIP" → it comes down in the same frame the splash starts to fade
 *   a shared page opens       → fonts (≤ 300 ms), on screen, a 500 ms beat; it comes down warm in 150 ms; the jolt and confetti at impact, smoke from 180 ms, white by 1450 ms, the last smoke gone at 2000 ms
 *   a tap                     → a buzz, it comes down again at once, confetti from the finger 150 ms later; nothing saved
 *   a module opens, or the invitation turns into the home page → it stays still
 */
export function TripDatesStamp({ dates }: { dates: TripDates }) {
  const lengthId = useId();
  const stage = useRef<HTMLSpanElement>(null);
  const slot = useRef<HTMLSpanElement>(null);
  const timers = useRef<{ burst?: number; rest?: number; jolt?: Animation }>({});
  const { range, length } = stampWords(dates);
  // Set once, at the first drawing: "pending" hides the stamp from the first paint until the opening starts.
  // React never writes it again, so play() owns the attribute after that.
  const [opening] = useState(() =>
    !playedThisVisit && !still() && typeof IntersectionObserver !== "undefined" ? "pending" : undefined,
  );

  // Brings the stamp down from the start, and drops a burst still waiting from the last start: one burst per start.
  const play = (from: () => { x: number; y: number }) => {
    const box = slot.current;
    if (!box) return;
    playedThisVisit = true;
    window.clearTimeout(timers.current.burst);
    window.clearTimeout(timers.current.rest);
    timers.current.jolt?.cancel();
    box.removeAttribute("data-play");
    if (still()) return;
    void box.offsetWidth; // Let the browser see it at rest, so the next stamp starts from the top.
    box.setAttribute("data-play", "run");
    // FlyerTitle draws the stamp right after the title block: that block jolts on impact.
    const title = stage.current?.previousElementSibling;
    if (title && typeof title.animate === "function")
      timers.current.jolt = title.animate(JOLT, { duration: ENTRANCE.jolt, delay: ENTRANCE.press });
    timers.current.burst = window.setTimeout(() => box.isConnected && burst(from()), ENTRANCE.press);
    // At rest the attribute goes, and with it the layers the motion needed, so the ink is crisp again.
    timers.current.rest = window.setTimeout(() => box.removeAttribute("data-play"), END + 50);
  };

  // The confetti is built before it is needed, so the first burst makes nothing.
  useEffect(prepareConfetti, []);

  // The opening. Each lift of the splash brings the stamp down at once: the page was ready under it. A page that opens in
  // sight waits for the fonts (300 ms at most), the stamp in view, then the beat. A layout effect, so the stamp listens
  // before the trip page tells the splash it is drawn (TripPage.tsx): a lift right after never finds it deaf.
  useLayoutEffect(() => {
    const box = slot.current;
    const pending = timers.current;
    if (!box) return;
    const stopLifts = onShown(() => !still() && play(() => middleOf(box)));
    let gone = false;
    let beat = 0;
    let watch: IntersectionObserver | undefined;
    const go = () => {
      beat = window.setTimeout(() => !gone && !playedThisVisit && play(() => middleOf(box)), ENTRANCE.beat);
    };
    if (opening === "pending" && !covered())
      void fontsReady().then(() => {
        if (gone || playedThisVisit) return;
        const place = box.getBoundingClientRect();
        if (place.bottom > 0 && place.top < window.innerHeight) return go();
        watch = new IntersectionObserver(
          ([entry]) => {
            if (!entry.isIntersecting) return;
            watch?.disconnect();
            go();
          },
          { threshold: 0.25 },
        );
        watch.observe(box);
      });
    return () => {
      gone = true;
      stopLifts();
      watch?.disconnect();
      window.clearTimeout(beat);
      window.clearTimeout(pending.burst);
      window.clearTimeout(pending.rest);
      pending.jolt?.cancel();
    };
  }, []);

  // A click with no pointer behind it (detail 0) is a key or a screen reader: the confetti pops from the stamp.
  const cheer = (event: MouseEvent<HTMLButtonElement>) => {
    buzz();
    const button = event.currentTarget;
    const tap = event.detail === 0 ? null : { x: event.clientX, y: event.clientY };
    play(() => tap ?? middleOf(button));
  };

  const timing = Object.fromEntries(Object.entries(ENTRANCE).map(([name, ms]) => [`--tds-${name}`, `${ms}ms`])) as CSSProperties;

  return (
    // The stage is the stamp's line under the title; it clips the stamp's big start at the column's sides only.
    <span ref={stage} className="tds-stage">
      <span ref={slot} className="tds-slot" data-play={opening} style={timing}>
        {/* Smoke rises from the mark on impact; it takes no taps, and the stage keeps it from widening the page. */}
        {SMOKE_DRIFT.map((dx, k) => (
          <span key={k} className="tds-smoke" aria-hidden="true" style={{ "--dx": `${dx}px`, "--k": k, left: `${30 + k * 18}%` } as CSSProperties} />
        ))}
        {/* The press moves this wrapper, so it never fights the button's own press under the finger. */}
        <span className="tds-motion">
          <button type="button" className="tds-mark" aria-label={`Trip dates, ${range.replace(" – ", " to ")}`} aria-describedby={lengthId} onClick={cheer}>
            {/* The ink: the double border and the words, with the rough mask on them only, so the focus ring stays whole. */}
            <span className="tds-ink">
              <span className="tds-face">
                <span className="tds-range">{range}</span>
                <span className="tds-length" id={lengthId}>
                  {length}
                </span>
              </span>
            </span>
          </button>
        </span>
      </span>
    </span>
  );
}
