import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Sheet } from "../../../components/Sheet";
import { TextConfirm, TextResults, tally } from "../../../components/TextSend";
import { COVERED_ATTRIBUTE, covered } from "../../../lib/shown";
import { MAX_RECIPIENTS, readPhones, sendProblem, smsText, textCrew, type TextResult } from "../../../lib/texts";

/*
 * The megaphone in the Feed's message bar ("Send a text to the group"), and its tip
 * (design exceptions 73 and 74). Any member who has joined may text the
 * crew from the bar: Feed + text posts the message and, after a confirm
 * that states the people and the most it can cost, texts its words to
 * everyone with a number. Texts are paid, so nothing here retries.
 */

/** What the bar needs to text: the trip and the sender's member name, which the sender puts before the words. */
export interface Texting {
  tripId: string;
  tripName: string;
  from: string;
  nameOf: (id: string) => string;
}

type Count = { state: "counting" } | { state: "ready"; count: number } | { state: "failed" } | { state: "none" } | { state: "tooMany"; count: number };

/**
 * The confirm before a Feed + text send: it counts everyone with a number
 * (the members' phones, read once; no number is shown), then states how
 * many people, the most it can cost and the text as a friend will read it.
 * Nothing is posted or sent until "Post and text"; Back or a close leaves
 * the bar as it was.
 *
 * Inputs: words — the plain words the text carries, null while closed; texting; onConfirm (with the count); onClose.
 * Output: the sheet.
 * Examples (checked on the emulator): 2 numbers saved, "Hi" → "Text 2 people?", "At most $0.30 …", "Bali trip: Dom: Hi …", "Post and text 2 people"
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
      setCount(n < 0 ? { state: "failed" } : n === 0 ? { state: "none" } : n > MAX_RECIPIENTS ? { state: "tooMany", count: n } : { state: "ready", count: n });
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
          preview={smsText(texting.tripName, words, texting.tripId, texting.from)}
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
                : count.state === "none"
                  ? "Nobody in this group has a number yet."
                  : `Goes to ${count.state === "tooMany" ? count.count : 0} people. At most ${MAX_RECIPIENTS} per text.`}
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
export type TextState = { state: "sending"; count: number } | { state: "done"; results: TextResult[]; textsToday: number } | { state: "problem"; text: string; detail?: string };

/**
 * Sends the bar's text once, through the same sender as "Text the crew",
 * to everyone with a number. It never retries: a send is paid.
 * Inputs: texting; words; count — from the confirm, for the "Texting…" line; report — called with each state.
 * Output: nothing; the states arrive through report.
 * Examples (checked on the emulator, sender not reached): offline → "No connection. Nothing was sent."
 */
export function sendText(texting: Texting, words: string, count: number, report: (state: TextState) => void): void {
  report({ state: "sending", count });
  void textCrew(texting.tripId, words.trim(), "all").then((outcome) =>
    report(outcome.ok ? { state: "done", results: outcome.results, textsToday: outcome.textsToday } : { state: "problem", ...sendProblem(outcome) }),
  );
}

/**
 * The one quiet line under the bar after a Feed + text send: "Texting 4
 * people…", then "Texted 4 people" or "Texted 3 · 1 not sent", which opens
 * each person's result; or the sender's refusal in the sheet's words.
 * Inputs: the state; nameOf.
 * Output: the line, and the results sheet while open.
 * Examples (checked on the emulator): a daily cap → "This trip has sent its 5 texts for today. Try again tomorrow."
 */
export function TextLine({ text, nameOf }: { text: TextState; nameOf: (id: string) => string }) {
  const [open, setOpen] = useState(false);
  if (text.state === "sending") return <p className="msg-note" role="status">Texting {text.count} {text.count === 1 ? "person" : "people"}…</p>;
  if (text.state === "problem") return <p className="msg-note" role="status">{text.text}{text.detail && ` (${text.detail})`}</p>;
  const { sent, failed, unknown } = tally(text.results);
  const line = failed === 0 && unknown === 0 ? `Texted ${sent} ${sent === 1 ? "person" : "people"}` : `Texted ${sent}${failed > 0 ? ` · ${failed} not sent` : ""}${unknown > 0 ? ` · ${unknown} not confirmed` : ""}`;
  return (
    <>
      <p className="msg-note" role="status">
        <button type="button" className="msg-note-link" onClick={() => setOpen(true)}>
          {line}
        </button>
      </p>
      {createPortal(
        <Sheet open={open} title="Texts" onClose={() => setOpen(false)}>
          <TextResults results={text.results} textsToday={text.textsToday} nameOf={nameOf}>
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

/** How long the bar stands in sight before the tip comes up. */
const BEAT_MS = 1200;
/** How long the tip takes to fade out; it unmounts after. */
const LEAVE_MS = 140;

/**
 * The megaphone tip (design exception 74; owner, 14 Dec 2026: "its only
 * for the micropghone dude", "wow i said replace micro phone with a
 * megaphone", "its send a text to the group"): a small frosted card over
 * the bar's megaphone, its caret on the megaphone's centre, the first time
 * a member has the bar on screen. "Got it", a tap on the megaphone, Escape
 * and a tap outside all close it and count as seen. It waits while the
 * splash covers the page, another sheet is open, or the bar is off screen,
 * and it never covers the field. While it shows, the megaphone wears its
 * hover tint, so the eye finds the control it names.
 *
 * Inputs: megaphone — the button; onSeen.
 * Output: the card while it shows.
 * Examples (checked on the emulator at 390 px and 1650 px): a new member scrolls to the Feed → "Send a text to the group" over the megaphone
 */
export function MegaphoneTip({ megaphone, onSeen }: { megaphone: RefObject<HTMLButtonElement>; onSeen: () => void }) {
  const [closed, setClosed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const clear = useClearMoment(megaphone, !closed);
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const show = clear && !closed;
  const seen = useRef(onSeen);
  seen.current = onSeen;
  const close = () => {
    if (leaving) return;
    setLeaving(true);
    seen.current();
  };

  useEffect(() => {
    if (!leaving) return;
    const gone = window.setTimeout(() => setClosed(true), LEAVE_MS);
    return () => window.clearTimeout(gone);
  }, [leaving]);

  // Above the megaphone, its right edge in line with the bar's, the caret over its centre; again whenever the bar grows.
  useLayoutEffect(() => {
    if (!show) return;
    const button = megaphone.current;
    const bar = button?.closest(".msg-bar");
    if (!button || !bar) return;
    const fit = () => {
      const b = button.getBoundingClientRect();
      const r = bar.getBoundingClientRect();
      setPlace({
        bottom: window.innerHeight - r.top + 12,
        right: document.documentElement.clientWidth - r.right,
        arrow: r.right - (b.left + b.width / 2),
        hole: spotlight(b, document.documentElement.clientWidth, window.innerHeight),
      });
    };
    fit();
    const grow = new ResizeObserver(fit);
    grow.observe(bar);
    window.addEventListener("resize", fit);
    window.addEventListener("scroll", fit, true);
    button.classList.add("tipped");
    return () => {
      grow.disconnect();
      window.removeEventListener("resize", fit);
      window.removeEventListener("scroll", fit, true);
      button.classList.remove("tipped");
    };
  }, [show, megaphone]);

  useEffect(() => {
    if (!show) return;
    const shut = (event: Event) => {
      if (event.type === "keydown" ? (event as KeyboardEvent).key === "Escape" : !box.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("pointerdown", shut);
    document.addEventListener("keydown", shut);
    return () => {
      document.removeEventListener("pointerdown", shut);
      document.removeEventListener("keydown", shut);
    };
  });

  if (!show || !place) return null;
  return createPortal(
    <>
      {/* The page dims behind the tip; the megaphone shows through a round hole and still takes its tap. */}
      <div className={`tip-scrim${leaving ? " leaving" : ""}`} style={{ clipPath: place.hole }} aria-hidden="true" />
      <div
        ref={box}
        className={`mic-tip${leaving ? " leaving" : ""}`}
        role="dialog"
        aria-modal="false"
        aria-labelledby="mic-tip-title"
        style={{ bottom: place.bottom, right: place.right, ["--arrow" as string]: `${place.arrow}px` }}
      >
        <div className="mic-tip-words">
          <p id="mic-tip-title" className="mic-tip-title">Send a text to the group</p>
          <p>Tap the megaphone and your message also goes to everyone's phone.</p>
        </div>
        <button type="button" className="mic-tip-ok" onClick={close}>
          Got it
        </button>
      </div>
    </>,
    document.body,
  );
}

/** Where the tip sits (fixed, from the window's bottom right) and the scrim's clip with its hole. */
interface Place {
  bottom: number;
  right: number;
  arrow: number;
  hole: string;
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
      const now = inSight && !covered() && !document.querySelector("dialog[open]");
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
    watch.observe(document.body, { attributes: true, attributeFilter: ["open"], childList: true, subtree: true });
    return () => {
      seen.disconnect();
      watch.disconnect();
      window.clearTimeout(beat);
    };
  }, [mic, wanted]);
  return clear;
}
