import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "../../../components/Icon";
import { Notice } from "../../../components/Notice";
import { buzz } from "../../../lib/buzz";
import type { WriteFailure } from "../../../lib/db";
import type { Itinerary as Stored, MemberId } from "../../../types/trip";
import { saveItinerary } from "../api/dates";
import { checkItinerary, ITINERARY_MAX, itineraryLines } from "../lib/dates";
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
 * A friend reads it as plain text, or sees the dates alone when there is
 * none. An organizer sees "Add the itinerary" when there is none; else the
 * itinerary itself is the button, on a soft fill. A tap turns it into a box
 * with the words in it. Leaving the box saves; Escape puts the words back.
 * There is no Edit or Save button. A cleared box removes the itinerary.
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
 *   an organizer taps the itinerary, Escape                                      → the old words again; nothing saved
 *   an organizer clears the box and taps away                                    → "Add the itinerary" again
 *   a friend                                                                     → the lines as plain text; no fill, no control
 */
export function Itinerary({ tripId, itinerary, editor }: ItineraryProps) {
  const saved = itinerary?.text ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  const [failure, setFailure] = useState<WriteFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const mounted = useRef(true);
  const refocus = useRef(false);
  // The words when the box opened: leaving it untouched writes nothing, even if another organizer saved meanwhile.
  const base = useRef("");
  // The box's blur also fires as it closes; these keep that blur from saving twice or saving cancelled words.
  const editing = useRef(false);
  const saving = useRef(false);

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

  // The box grows with its lines, as the mock's does, on every browser (Safari has no field-sizing).
  useLayoutEffect(() => {
    const field = box.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight + 4}px`;
  }, [draft]);

  if (!editor) {
    if (!saved) return null;
    return (
      <div className="itin" role="group" aria-label="Itinerary">
        <Lines text={saved} />
      </div>
    );
  }

  const open = () => {
    buzz();
    editing.current = true;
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
      return (
        <button ref={button} type="button" className="itin-add" onClick={open}>
          <Icon name="plus" size={18} />
          Add the itinerary
        </button>
      );
    }
    return (
      <button ref={button} type="button" className="itin tap" onClick={open} aria-label={`Itinerary: ${saved}. Change it`}>
        <Lines text={saved} />
      </button>
    );
  }

  const save = async (focusBack: boolean) => {
    if (!editing.current || saving.current) return;
    const change = checkItinerary(draft, base.current);
    if (change.kind === "none") return close(focusBack);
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

  return (
    <div className="itin-edit">
      <textarea
        ref={box}
        className="itin-field"
        aria-label="Itinerary"
        value={draft}
        maxLength={ITINERARY_MAX}
        rows={4}
        placeholder="🌴 Tue Feb 16 – Mon Feb 22: Bali (6 nights)"
        autoFocus
        readOnly={busy}
        aria-busy={busy}
        onFocus={(event) => {
          // The caret at the end, so a tap adds to the plan rather than selecting it all.
          const end = event.currentTarget.value.length;
          event.currentTarget.setSelectionRange(end, end);
        }}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => void save(false)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          // Escape belongs to the itinerary here, not to anything around it.
          event.preventDefault();
          event.stopPropagation();
          if (!saving.current) close(true);
        }}
      />
      {failure ? <Notice>{failure === "refused" ? "This was not saved." : "No connection"}</Notice> : slow && <Notice>No connection</Notice>}
    </div>
  );
}

/** The itinerary's lines as typed: a leading emoji hangs in its own column, a line without one starts at the edge, and a blank line keeps its height. */
function Lines({ text }: { text: string }) {
  return (
    <>
      {itineraryLines(text).map(({ lead, words }, index) => (
        <span key={index} className={lead ? "ln" : "ln plain"}>
          {lead && <span className="e">{lead}</span>}
          {words || (lead ? "" : " ")}
        </span>
      ))}
    </>
  );
}
