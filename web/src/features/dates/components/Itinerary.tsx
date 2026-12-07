import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "../../../components/Icon";
import { MarkedRuns } from "../../../components/MarkedRuns";
import { MarksField, type MarksHandle } from "../../../components/MarksField";
import { Notice } from "../../../components/Notice";
import { onStampOpening, stampOnPage } from "../../../components/TripDatesStamp";
import { buzz } from "../../../lib/buzz";
import type { WriteFailure } from "../../../lib/db";
import { plainMarks } from "../../../lib/marks";
import type { Itinerary as Stored, MemberId } from "../../../types/trip";
import { saveItinerary } from "../api/dates";
import { checkItinerary, ITINERARY_MAX, ITINERARY_STORED_MAX, itineraryLines } from "../lib/dates";
import { playSmokeEntrance } from "./smokeEntrance";
import "./Itinerary.css";

/** How long a save may wait before the box says it has no connection; the write still lands later. */
const SLOW_MS = 5000;

interface ItineraryProps {
  tripId: string;
  /** The stored itinerary; absent when nobody has written one. */
  itinerary: Stored | undefined;
  /** The organizer's member when this device may change it; null or absent for everyone else. */
  editor?: MemberId | null;
}

/**
 * The itinerary under the Trip dates stamp (design exception 67, the
 * owner's mock 1): the plan as an organizer typed it, one line per line,
 * a leading emoji hung apart so a long line wraps under its words. The
 * home page draws it only once the dates are confirmed; while the crew
 * votes, it waits, kept.
 *
 * Its words carry the bold, italic, underline and bullets an organizer gave
 * them; a bullet hangs where an emoji would.
 *
 * A friend reads it as text, or sees the dates alone when there is none.
 * An organizer sees "Add the itinerary" when there is none; else the
 * itinerary itself is the button, and at rest it looks exactly as a
 * friend's: the soft fill shows only under the finger (owner: "the
 * background should only activate when we click in the invisible box"). A
 * tap turns it into a box with the words in it, the poll's question field
 * (MarksField: B, I, U and bullets over the words, the same keys; owner:
 * "same text edit that the poll has"). Leaving the box saves, Ctrl or
 * ⌘ with Enter saves too, and Escape puts the words back. There is no Edit
 * or Save button. A cleared box removes the itinerary.
 *
 * It comes in on smoke off the stamp (smokeEntrance.ts, the owner's pick
 * "smoke off the stamp"): puffs roll off the stamp's foot and drift down
 * on a slant to each line, and each line condenses out of them; "Add the
 * itinerary" condenses the same way. It
 * comes in at the stamp's impact each time the stamp's opening plays: each
 * opening of the trip page, each lift of the splash, and the dates
 * confirmed live. Until then it keeps its place unseen, as the stamp does.
 * New words come in the same way at once: an organizer's own save, another
 * organizer's save, or the itinerary arriving after the stamp landed. A tap
 * on the stamp, Escape, and unchanged or removed words bring nothing in.
 * Under reduced motion it shows from the start, with no smoke.
 *
 * Inputs: the trip, the stored itinerary, and the organizer's member if
 * this device may change it.
 * Output: the words, the button, or the box; nothing for a friend when
 * there is no itinerary. Unchanged words close the box with no write; when
 * another organizer saves while this box is open, the box keeps what this
 * organizer typed, and the last save wins on every phone. A refused write
 * keeps the box and the typed words with "This was not saved."; with no
 * answer for 5 s it says "No connection", and the write lands when the
 * connection is back. Nothing retries by itself.
 * Examples (checked on the emulator at 390 px and 1650 px):
 *   an organizer, none yet, taps "Add the itinerary", types two lines, taps away → the two lines under the stamp on every phone
 *   an organizer selects "Bali", taps B, taps away                              → "Bali" bold on every phone; it comes in on smoke
 *   an organizer taps the itinerary, Escape                                      → the old words again; nothing saved
 *   an organizer clears the box and taps away                                    → "Add the itinerary" again
 *   a friend                                                                     → the lines with their styles; no fill, no control
 *   "OPEN THE TRIP"                                                              → the stamp lands; smoke rolls off it into the lines, which condense from 450 ms
 *   an organizer saves changed words                                             → the new words come in on smoke off the stamp
 */
export function Itinerary({ tripId, itinerary, editor }: ItineraryProps) {
  const saved = itinerary?.text ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  const [failure, setFailure] = useState<WriteFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const field = useRef<MarksHandle>(null);
  // True from a tap on the itinerary until the box it opens has the focus.
  const opening = useRef(false);
  const mounted = useRef(true);
  const refocus = useRef(false);
  // The words when the box opened: leaving it untouched writes nothing, even if another organizer saved meanwhile.
  const base = useRef("");
  // The box's blur also fires as it closes; these keep that blur from saving twice or saving cancelled words.
  const editing = useRef(false);
  const saving = useRef(false);
  // The itinerary's place, with the smoke's layer; the words last brought in (null before it shows); how to stop the entrance.
  const root = useRef<HTMLDivElement>(null);
  const entered = useRef<string | null>(null);
  const stopEntrance = useRef(() => {});

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // After the box closes from the keyboard, focus goes back to the itinerary, so a keyboard user stays where they were.
  useEffect(() => {
    if (draft !== null || !refocus.current) return;
    refocus.current = false;
    button.current?.focus();
  });

  // Each opening of the stamp brings the itinerary in from the impact, unless its box is open. A layout effect, as the
  // stamp's own: a lift of the splash right after the first drawing never finds it deaf. Unmounting stops the smoke.
  useLayoutEffect(() => {
    const stopListening = onStampOpening(({ mark, impactIn }) => {
      const place = root.current;
      if (!place || editing.current) return;
      stopEntrance.current();
      stopEntrance.current = enter(place, mark, impactIn);
    });
    return () => {
      stopListening();
      stopEntrance.current();
      entered.current = null;
    };
  }, []);

  // When it first shows, and when the words change with the box shut, it comes in: at the stamp's coming opening if
  // there is one (unseen until then), else at once. Removed words leave what remains at rest.
  useLayoutEffect(() => {
    const place = root.current;
    if (!place) return void (entered.current = null);
    if (draft !== null || entered.current === saved) return;
    const first = entered.current === null;
    entered.current = saved;
    stopEntrance.current();
    if (!first && !saved) return;
    const stamp = stampOnPage();
    if (stamp.waiting) return void place.setAttribute("data-play", "pending");
    stopEntrance.current = enter(place, stamp.mark, 0);
  });

  // The box takes the focus as it opens, still inside the tap, so a phone raises its keyboard; the cursor goes to the end.
  useLayoutEffect(() => {
    if (draft === null || !opening.current) return;
    opening.current = false;
    field.current?.focus();
  }, [draft]);

  // The itinerary's place: the smoke's layer, then the words, the button or the box.
  const place = (content: ReactNode) => (
    <div ref={root} className="itin-at">
      <span className="itin-smoke" aria-hidden="true" />
      {content}
    </div>
  );

  if (!editor) {
    if (!saved) return null;
    return place(
      <div className="itin" role="group" aria-label="Itinerary">
        <Lines text={saved} />
      </div>,
    );
  }

  const open = () => {
    buzz();
    // A tap during the entrance ends it; one before the stamp's opening shows the box at once.
    stopEntrance.current();
    root.current?.removeAttribute("data-play");
    editing.current = true;
    opening.current = true;
    base.current = saved;
    setDraft(saved);
  };

  const close = (focusBack: boolean) => {
    editing.current = false;
    refocus.current = focusBack;
    setDraft(null);
    setFailure(null);
  };

  if (draft === null) {
    if (!saved) {
      return place(
        <button ref={button} type="button" className="itin-add" onClick={open}>
          <Icon name="plus" size={18} />
          Add the itinerary
        </button>,
      );
    }
    return place(
      <button ref={button} type="button" className="itin tap" onClick={open} aria-label={`Itinerary: ${plainMarks(saved)}. Change it`}>
        <Lines text={saved} />
      </button>,
    );
  }

  const save = async (focusBack: boolean) => {
    if (!editing.current || saving.current) return;
    const change = checkItinerary(draft, base.current);
    if (change.kind === "none") return close(focusBack);
    // Words within ITINERARY_MAX styled letter by letter can outgrow what the rules take; say so now, not after a queued write.
    if (change.kind === "save" && change.text.length > ITINERARY_STORED_MAX) return setFailure("refused");
    saving.current = true;
    setBusy(true);
    setFailure(null);
    const timer = window.setTimeout(() => mounted.current && setSlow(true), SLOW_MS);
    const result = await saveItinerary(tripId, change.kind === "save" ? change.text : "", editor);
    window.clearTimeout(timer);
    saving.current = false;
    if (!mounted.current) return;
    setBusy(false);
    setSlow(false);
    if (!result.ok) return setFailure(result.reason);
    buzz();
    close(focusBack);
  };

  return place(
    <div
      className="itin-edit"
      // Leaving the box saves; moving between its words and its B, I, U and bullets does not.
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) void save(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // Escape belongs to the itinerary here, not to anything around it.
        event.preventDefault();
        event.stopPropagation();
        if (!saving.current) close(true);
      }}
    >
      <div className="itin-field">
        <MarksField
          ref={field}
          label="Itinerary"
          value={draft}
          onChange={setDraft}
          maxLength={ITINERARY_MAX}
          placeholder="🌴 Tue Feb 16 – Mon Feb 22: Bali (6 nights)"
          readOnly={busy}
          onSubmit={() => void save(true)}
        />
      </div>
      {failure ? <Notice>{failure === "refused" ? "This was not saved." : "No connection"}</Notice> : slow && <Notice>No connection</Notice>}
    </div>,
  );
}

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Brings in what the itinerary's place shows now on smoke off the stamp:
 * the lines, or "Add the itinerary" as one line. It shows the place first, if it waited unseen.
 *
 * Inputs: place — the itinerary's place (.itin-at); stamp — the stamp's
 * button, or null for no smoke; impactIn — ms until the stamp hits.
 * Output: how to stop it; under reduced motion nothing moves and the stop does nothing.
 * Examples (checked on the emulator):
 *   a friend's three lines, impactIn 150 → smoke from the stamp at 150 ms, the lines from 600 ms
 *   "Add the itinerary", stamp null      → the button condenses at 450 ms, with no smoke
 */
function enter(place: HTMLElement, stamp: HTMLElement | null, impactIn: number): () => void {
  place.removeAttribute("data-play");
  const layer = place.querySelector<HTMLElement>(".itin-smoke");
  if (still() || !layer) return () => {};
  const add = place.querySelector<HTMLElement>(".itin-add");
  const lines = add ? [add] : [...place.querySelectorAll<HTMLElement>(".itin .ln")];
  return playSmokeEntrance({ layer, stamp, lines, impactIn });
}

/**
 * The itinerary's lines as typed, with their styles: what leads a line (an
 * emoji, or a bullet) hangs in its own column, a line without one starts
 * at the edge, the dates part before the first ": " is heavier, and a
 * blank line keeps its height.
 */
function Lines({ text }: { text: string }) {
  return (
    <>
      {itineraryLines(text).map(({ lead, dates, runs }, index) => (
        <span key={index} className={lead ? "ln" : "ln plain"}>
          {lead && <span className="e">{lead}</span>}
          {dates.length > 0 && (
            <span className="d">
              <MarkedRuns runs={dates} />
            </span>
          )}
          {runs.length ? <MarkedRuns runs={runs} /> : lead || dates.length ? "" : " "}
        </span>
      ))}
    </>
  );
}
