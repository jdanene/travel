import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Sheet } from "../../../components/Sheet";
import { TextConfirm, TextResults, tally } from "../../../components/TextSend";
import { COVERED_ATTRIBUTE, covered } from "../../../lib/shown";
import { readPhones, sendProblem, smsText, textCrew, type TextResult } from "../../../lib/texts";

/*
 * The megaphone in the Feed's message bar ("Send a text to the group"), and its tip
 * (design exceptions 73 and 74). Any member who has joined may text the
 * crew from the bar: Feed + text posts the message and, after a confirm
 * that states how many people get it, texts its words to
 * everyone with a number. Texts are paid, so nothing here retries.
 */

/** What the bar needs to text: the trip and the sender's member name, which the sender puts before the words. */
export interface Texting {
  tripId: string;
  tripName: string;
  from: string;
  nameOf: (id: string) => string;
}

type Count = { state: "counting" } | { state: "ready"; count: number } | { state: "failed" } | { state: "none" };

/**
 * The confirm before a Feed + text send: it counts everyone with a number
 * (the members' phones, read once; no number is shown), then states how
 * many people and the text as a friend will read it.
 * Nothing is posted or sent until "Post and text"; Back or a close leaves
 * the bar as it was.
 *
 * Inputs: words — the plain words the text carries, null while closed; texting; onConfirm (with the count); onClose.
 * Output: the sheet.
 * Examples (checked on the emulator): 2 numbers saved, "Hi" → "Text 2 people?", "Dom: Hi", "Post and text 2 people"
 */
export function ConfirmText({ words, texting, onConfirm, onClose }: { words: string | null; texting: Texting; onConfirm: (count: number) => void; onClose: () => void }) {
  const [count, setCount] = useState<Count>({ state: "counting" });
  const open = words !== null;
  useEffect(() => {
    if (!open) return;
    let live = true;
    setCount({ state: "counting" });
    void readPhones(texting.tripId).then((result) => {
      if (!live) return;
      const n = result.ok ? Object.keys(result.value ?? {}).length : -1;
      setCount(n < 0 ? { state: "failed" } : n === 0 ? { state: "none" } : { state: "ready", count: n });
    });
    return () => {
      live = false;
    };
  }, [open, texting.tripId]);

  return (
    <Sheet open={open} title="Feed + text" onClose={onClose}>
      {count.state === "ready" && words !== null ? (
        <TextConfirm
          count={count.count}
          preview={smsText(words, texting.from)}
          sending={false}
          sendLabel={`Post and text ${count.count} ${count.count === 1 ? "person" : "people"}`}
          onSend={() => onConfirm(count.count)}
          onBack={onClose}
        />
      ) : (
        <div className="text-crew text-confirm">
          <p className="sub" role="status">
            {count.state === "counting"
              ? "Counting numbers…"
              : count.state === "failed"
                ? "Couldn't check who gets it."
                : "Nobody in this group has a number yet."}
          </p>
          <button type="button" className="btn sec" onClick={onClose}>
            Back
          </button>
        </div>
      )}
    </Sheet>
  );
}

/** What became of the last text from the bar. */
export type TextState = { state: "sending" } | { state: "done"; results: TextResult[] } | { state: "problem"; text: string };

/**
 * Sends the bar's text once, through the same sender as "Text the crew",
 * to everyone with a number, naming the Feed line it goes with, so the
 * sender can mark that line once a text went out. It never retries: a
 * send is paid.
 * Inputs: texting; words; lineId — the post's activity id; report — called with each state.
 * Output: nothing; the states arrive through report.
 * Examples (checked on the emulator, sender not set up): → "Texting is not set up yet. Nothing was sent."
 */
export function sendText(texting: Texting, words: string, lineId: string, report: (state: TextState) => void): void {
  report({ state: "sending" });
  void textCrew(texting.tripId, words.trim(), "all", undefined, lineId).then((outcome) =>
    report(outcome.ok ? { state: "done", results: outcome.results } : { state: "problem", text: sendProblem(outcome).text }),
  );
}

/** How long a line about texting stays under the bar before it fades. */
const LINE_MS = 5000;

/**
 * The line under the bar after a Feed + text send, only when something went
 * wrong (owner, 14 Dec 2026: "why is something saying i text 1 person why
 * is that even there", "how does it go away though"): "Not sent to 2
 * people", which opens each person's result, or the sender's refusal in
 * the sheet's words. It fades after 5 seconds; typing, the megaphone and
 * the next send clear it at once (the bar's onGone and setTexted). While
 * the results are open it waits.
 * Inputs: the state; nameOf; onGone — called when it has faded.
 * Output: the line and its results sheet, or nothing.
 * Examples (checked on the emulator): all sent → nothing; 1 refused → "Not sent to 1 person", gone after 5 s
 */
export function TextLine({ text, nameOf, onGone }: { text: TextState; nameOf: (id: string) => string; onGone: () => void }) {
  const [open, setOpen] = useState(false);
  const [fading, setFading] = useState(false);
  const { failed, unknown } = text.state === "done" ? tally(text.results) : { failed: 0, unknown: 0 };
  const shows = text.state === "problem" || (text.state === "done" && failed + unknown > 0);
  const gone = useRef(onGone);
  gone.current = onGone;
  useEffect(() => {
    if (!shows || open) return;
    const fade = window.setTimeout(() => setFading(true), LINE_MS);
    const end = window.setTimeout(() => gone.current(), LINE_MS + 300);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(end);
      setFading(false);
    };
  }, [shows, open, text]);
  if (!shows) return null;
  if (text.state === "problem") return <p className={`msg-note${fading ? " fading" : ""}`} role="status">{text.text}</p>;
  const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
  const line = failed > 0 ? `Not sent to ${people(failed + unknown)}` : `Not confirmed for ${people(unknown)}`;
  return (
    <>
      <p className={`msg-note${fading ? " fading" : ""}`} role="status">
        <button type="button" className="msg-note-link" onClick={() => setOpen(true)}>
          {line}
        </button>
      </p>
      {createPortal(
        <Sheet open={open} title="Texts" onClose={() => setOpen(false)}>
          <TextResults results={text.state === "done" ? text.results : []} nameOf={nameOf}>
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              Done
            </button>
          </TextResults>
        </Sheet>,
        document.body,
      )}
    </>
  );
}

/** The tip comes up as soon as the bar is in sight (owner, 14 Dec 2026: "it should be immediately"). */
const BEAT_MS = 0;
/** How long the tip takes to fade out; it unmounts after. */
const LEAVE_MS = 140;

/** What the trip page hands the guide for this visit (crew's megaphoneTip). */
export interface GuideCalls {
  shown: () => void;
  hide: () => void;
  never: () => void;
}

/**
 * The megaphone guide (design exception 74; owner, 14 Dec 2026: "its only
 * for the micropghone dude", "wow i said replace micro phone with a
 * megaphone", "dont coach markes general grey everyhtiong else behind?",
 * "we want it like this font + arrow", "the teach tip should always show
 * as well … if i refresh it shows; stop showing if person has accessed the
 * app 8 times or selects never show again"): on each open of the trip,
 * while the trip page still offers it, the page dims all but a round hole
 * over the megaphone, and white handwritten words with a hand-drawn arrow
 * point at it. A tap anywhere, Escape, or a tap on the megaphone itself
 * (which also turns it on) hides it for this visit; "Never show again"
 * hides it for good. It waits while the splash covers the page, another
 * sheet is open, or the bar is off screen; the words never cover the hole.
 *
 * Inputs: megaphone — the button; calls — shown (counts this open), hide, never.
 * Output: the guide while it shows.
 * Examples (checked on the emulator at 390 px and 1650 px): a member opens the trip → the page dims, "TAP THE MEGAPHONE …" with an arrow to it
 */
export function MegaphoneTip({ megaphone, calls }: { megaphone: RefObject<HTMLButtonElement>; calls: GuideCalls }) {
  const [closed, setClosed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const clear = useClearMoment(megaphone, !closed);
  const [place, setPlace] = useState<DOMRect | null>(null);
  const show = clear && !closed;
  const call = useRef(calls);
  call.current = calls;
  const close = (forGood = false) => {
    if (leaving) return;
    setLeaving(true);
    if (forGood) call.current.never();
    else call.current.hide();
  };
  // This open counts once the guide is up.
  useEffect(() => {
    if (show) call.current.shown();
  }, [show]);

  useEffect(() => {
    if (!leaving) return;
    const gone = window.setTimeout(() => setClosed(true), LEAVE_MS);
    return () => window.clearTimeout(gone);
  }, [leaving]);

  // The megaphone's place on screen, again whenever the bar grows, the window changes or the page scrolls.
  useLayoutEffect(() => {
    if (!show) return;
    const button = megaphone.current;
    const bar = button?.closest(".msg-bar");
    if (!button || !bar) return;
    const fit = () => setPlace(button.getBoundingClientRect());
    fit();
    const grow = new ResizeObserver(fit);
    grow.observe(bar);
    window.addEventListener("resize", fit);
    window.addEventListener("scroll", fit, true);
    return () => {
      grow.disconnect();
      window.removeEventListener("resize", fit);
      window.removeEventListener("scroll", fit, true);
    };
  }, [show, megaphone]);

  // A tap anywhere closes it; a tap on the megaphone goes on to the button, through the hole.
  useEffect(() => {
    if (!show) return;
    const shut = (event: Event) => {
      // "Never show again" acts on its own click.
      if (event.type === "pointerdown" && (event.target as Element | null)?.closest?.(".tip-guide-never")) return;
      if (event.type === "pointerdown" || (event as KeyboardEvent).key === "Escape") close();
    };
    document.addEventListener("pointerdown", shut);
    document.addEventListener("keydown", shut);
    return () => {
      document.removeEventListener("pointerdown", shut);
      document.removeEventListener("keydown", shut);
    };
  });

  if (!show || !place) return null;
  const at = guideLayout(place, document.documentElement.clientWidth, window.innerHeight);
  return createPortal(
    <div className={`tip-guide${leaving ? " leaving" : ""}`} role="dialog" aria-modal="false" aria-labelledby="tip-guide-words">
      {/* The page dims behind the guide; the megaphone shows through a round hole and still takes its tap. */}
      <div className="tip-scrim" style={{ clipPath: at.hole }} aria-hidden="true" />
      <p id="tip-guide-words" className="tip-guide-words" style={at.words}>
        Tap the megaphone and your message also goes to everyone's phone
      </p>
      <svg className={`tip-guide-arrow${at.below ? " up" : ""}`} style={at.arrow} viewBox="0 0 70 60" width="70" height="60" aria-hidden="true">
        <path d="M5 4.5c8.6 1.2 19.4 3.9 29.8 10.6 9.6 6.3 17.7 15.4 22.6 27.9.9 2.4 1.7 5.6 2.6 10.6" />
        <path d="M52.6 46.2c2.6 2.6 5.1 5.4 7.6 8.6 1.7-3.6 3.1-7.2 4.3-11" />
      </svg>
      <p className="tip-guide-hint" style={at.hint}>
        <svg viewBox="0 0 32 40" width="26" height="32" aria-hidden="true">
          <path d="M12.5 21V8.2a2.4 2.4 0 0 1 4.8 0V18m0-2.6a2.4 2.4 0 0 1 4.8 0v3.2m0-1.4a2.4 2.4 0 0 1 4.8 0v5.6c0 6.6-3.9 11.6-10 11.6h-1c-3.7 0-5.9-1.8-7.8-4.9l-3.8-6.6a2.2 2.2 0 0 1 3.7-2.4l2.5 3.4" />
          <path d="M8.6 6.4a7 7 0 0 1 12.6 0M5.2 4.2a11 11 0 0 1 19.4 0" />
        </svg>
        Tap anywhere to hide this guide
      </p>
      <button type="button" className="tip-guide-never" style={at.never} onClick={() => close(true)}>
        Never show again
      </button>
    </div>,
    document.body,
  );
}

/**
 * Lays out the guide around the megaphone: the words above and to the
 * left of it with the arrow down to it, or below with the arrow up when
 * the button sits too near the top; the hint at the bottom centre, or at
 * the top when the button sits near the bottom, "Never show again" under it. Everything stays inside
 * the window and off the hole.
 * Inputs: b — the megaphone's rect; width, height — the window.
 * Output: the scrim's clip and each piece's fixed position.
 */
function guideLayout(b: DOMRect, width: number, height: number) {
  const cx = b.left + b.width / 2;
  const below = b.top < 210;
  const right = Math.min(width - 16, Math.max(cx - 28, 196));
  const wordsWidth = Math.min(300, right - 16);
  const arrowTop = below ? b.bottom + 6 : b.top - 66;
  // The hint and "Never show again" sit at the bottom, or at the top when the bar is near the bottom.
  const low = below || b.bottom < height - 170;
  return {
    hole: spotlight(b, width, height),
    below,
    arrow: { left: cx - 64, top: arrowTop },
    words: below
      ? { left: right - wordsWidth, width: wordsWidth, top: arrowTop + 56 }
      : { left: right - wordsWidth, width: wordsWidth, bottom: height - arrowTop - 8 },
    hint: low ? { bottom: 64 } : { top: 28 },
    never: low ? { bottom: 20 } : { top: 72 },
  };
}

/** The scrim's clip: the whole window less a round-ended hole 4 px around the button (even-odd, so taps pass through the hole). */
function spotlight(b: DOMRect, width: number, height: number): string {
  const x = b.left - 4, y = b.top - 4, w = b.width + 8, h = b.height + 8, r = h / 2;
  return `path(evenodd, "M0 0H${width}V${height}H0Z M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z")`;
}

/**
 * True while the tip may show: the page is out from under the splash, no
 * sheet is open, and the megaphone is on screen, for a beat.
 * Inputs: mic — the megaphone; wanted — false stops the watch.
 * Output: true while clear.
 */
function useClearMoment(mic: RefObject<HTMLElement>, wanted: boolean): boolean {
  const [clear, setClear] = useState(false);
  useEffect(() => {
    const button = mic.current;
    if (!wanted || !button) return setClear(false);
    let beat: number | undefined;
    let inSight = false;
    let free: boolean | null = null;
    const check = () => {
      // The trip dates stamp plays first (owner: "or at least after the animation"); data-play is set only while it plays.
      const now = inSight && !covered() && !document.querySelector("dialog[open]") && !document.querySelector(".tds-slot[data-play]");
      if (now === free) return;
      free = now;
      window.clearTimeout(beat);
      if (now) beat = window.setTimeout(() => setClear(true), BEAT_MS);
      else setClear(false);
    };
    const seen = new IntersectionObserver(([entry]) => {
      inSight = entry.isIntersecting;
      check();
    }, { threshold: 1 });
    seen.observe(button);
    const watch = new MutationObserver(check);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: [COVERED_ATTRIBUTE] });
    watch.observe(document.body, { attributes: true, attributeFilter: ["open", "data-play"], childList: true, subtree: true });
    return () => {
      seen.disconnect();
      watch.disconnect();
      window.clearTimeout(beat);
    };
  }, [mic, wanted]);
  return clear;
}
