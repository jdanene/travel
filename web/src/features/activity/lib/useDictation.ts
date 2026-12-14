import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Speech to text for the Feed's message bar, through the browser's own Web
 * Speech API (Chrome, Edge and Safari; Firefox has none): any friend taps
 * the mic and speaks the message (design exception 73).
 *
 * What it decides, so the bar does not have to:
 * - The words land in the field as they are heard, through the writer the
 *   bar gives on each tap (intoTextarea for the message, MarksField's
 *   live() for a poll's question): at the cursor, else at the end, with a
 *   space on either side where needed. The field shows the guesses as they
 *   firm up; what the field shows is the message, so stopping keeps it
 *   exactly as seen and drops anything heard after.
 * - The field's limit holds: the words that fit go in, and listening stops
 *   there.
 * - The microphone is asked for only on the first tap, by the browser.
 * - "No speech heard" and an aborted session stop quietly; a refused
 *   microphone is "blocked"; anything else (no network, no microphone, a
 *   language the service lacks) is "failed".
 * - A second tap within 600 ms of the first is ignored, so a double tap
 *   never starts and stops at once. Leaving the screen (unmount) stops it.
 */

/** What the bar needs to draw the button and its one line. */
export interface Dictation {
  /** False where the browser has no speech API: draw no button at all. */
  supported: boolean;
  listening: boolean;
  /** Why the last try ended badly, until the next tap; null when it did not. */
  problem: "blocked" | "failed" | null;
  /** Starts listening, or stops it. */
  toggle: () => void;
  /** Stops listening, keeping the words the field shows. Safe when not listening. */
  stop: () => void;
}

/** The two parts of the Web Speech API this hook reads; TypeScript's DOM types do not carry it. */
interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
}
type RecognizerClass = new () => Recognizer;

/** Puts everything heard so far into the field, in place of what it put before; true when the field is full. */
export type Writer = (heard: string) => boolean;

const Recognition: RecognizerClass | undefined =
  typeof window === "undefined"
    ? undefined
    : ((window as unknown as { SpeechRecognition?: RecognizerClass }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: RecognizerClass }).webkitSpeechRecognition);

/** Taps closer together than this are one tap. */
const DOUBLE_TAP_MS = 600;

/**
 * Puts heard words between the text before and after the cursor, with a
 * single space on each side where the neighbours are not already spaced,
 * and cuts the heard words so the whole stays within the limit.
 *
 * Inputs: before and after — the field's text either side of the cursor
 * when listening began; heard — everything heard since, as one string;
 * max — the field's character limit.
 * Output: the field's new text, and whether the limit cut the words.
 * Examples (useDictation.test.ts):
 *   withHeard("Flights", "are", " booked", 300) → { text: "Flights are booked", full: false }
 *   withHeard("", "  hi  there ", "", 300)     → { text: "hi there", full: false }
 *   withHeard("abcd", "efgh", "", 7)           → { text: "abcd ef", full: true }
 */
export function withHeard(before: string, heard: string, after: string, max: number): { text: string; full: boolean } {
  const words = heard.trim().replace(/\s+/g, " ");
  if (!words) return { text: before + after, full: false };
  const lead = before && !/\s$/.test(before) ? " " : "";
  const tail = after && !/^\s/.test(after) ? " " : "";
  const room = max - before.length - lead.length - tail.length - after.length;
  const fits = words.length <= room;
  const kept = fits ? words : words.slice(0, Math.max(0, room)).trimEnd();
  return { text: kept ? before + lead + kept + tail + after : before + after, full: !fits };
}

/**
 * The writer for a plain text field: heard words go at the cursor when
 * the field has focus, else at the end, within the field's maxLength.
 * Inputs: box — the field; onText — called with the field's whole new text.
 * Output: the writer, or null without a field.
 * Examples (checked in Chrome, SpeechRecognition stubbed): "Flights " in the field, "are booked" heard → "Flights are booked"
 */
export function intoTextarea(box: HTMLTextAreaElement | null, onText: (text: string) => void): Writer | null {
  if (!box) return null;
  const focused = document.activeElement === box;
  const before = box.value.slice(0, focused ? box.selectionStart : box.value.length);
  const after = box.value.slice(focused ? box.selectionEnd : box.value.length);
  const max = box.maxLength > 0 ? box.maxLength : Infinity;
  return (heard) => {
    const { text, full } = withHeard(before, heard, after, max);
    onText(text);
    return full;
  };
}

/**
 * Inputs: target — called on each tap that starts listening; it returns
 * the writer for the field the words go into, or null when there is none.
 * Output: see Dictation.
 * Examples (checked in Chrome on the emulator, with SpeechRecognition stubbed):
 *   "Flights " in the field, tap, "are booked" heard → "Flights are booked"; listening until a second tap
 *   permission refused                              → listening false, problem "blocked"
 *   Firefox                                         → supported false
 */
export function useDictation(target: () => Writer | null): Dictation {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<Dictation["problem"]>(null);
  const session = useRef<Recognizer | null>(null);
  const lastTap = useRef(0);
  const aim = useRef(target);
  aim.current = target;

  const stop = useCallback(() => {
    const recognizer = session.current;
    if (!recognizer) return;
    session.current = null;
    setListening(false);
    // abort, not stop: stop would deliver late results after the friend saw the field settle.
    recognizer.abort();
  }, []);

  const begin = () => {
    const write = aim.current();
    if (!Recognition || !write) return;
    const recognizer = new Recognition();
    recognizer.lang = navigator.language;
    recognizer.continuous = true;
    recognizer.interimResults = true;
    // Every handler checks it still owns the session: a stopped recognizer's late events change nothing.
    recognizer.onresult = (event) => {
      if (session.current !== recognizer) return;
      const heard = Array.from(event.results, (result) => result[0]?.transcript ?? "").join(" ");
      if (write(heard)) stop();
    };
    recognizer.onerror = (event) => {
      if (session.current !== recognizer) return;
      if (event.error === "not-allowed") setProblem("blocked");
      else if (event.error !== "no-speech" && event.error !== "aborted") setProblem("failed");
    };
    recognizer.onend = () => {
      if (session.current !== recognizer) return;
      session.current = null;
      setListening(false);
    };
    setProblem(null);
    session.current = recognizer;
    try {
      recognizer.start();
      setListening(true);
    } catch {
      session.current = null;
      setProblem("failed");
    }
  };

  const toggle = () => {
    const now = Date.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) return;
    lastTap.current = now;
    if (session.current) stop();
    else begin();
  };

  useEffect(() => stop, [stop]);

  return { supported: Recognition !== undefined, listening, problem, toggle, stop };
}
