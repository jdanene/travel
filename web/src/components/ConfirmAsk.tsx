import { useEffect, useRef } from "react";
import "./ConfirmAsk.css";

interface ConfirmAskProps {
  /** The question, which names what goes and for whom: "Delete for everyone?". */
  question: string;
  /** The word on the button that does it: "Delete", "Remove". */
  yes: string;
  /** A smaller line after the question that says what stays: "Only this line goes.". */
  note?: string;
  onYes: () => void;
  /** Leaves everything as it was. */
  onKeep: () => void;
  /** The place's own class, for its size and colours: "fp-ask" in the Feed. */
  className?: string;
}

/**
 * The one question before something goes for everyone, in place of the
 * control that asked it: the question, then the doing button, then
 * "Keep". The Feed asks it before a line or a reply goes (design
 * exception 32), the stay sheet before a stay goes (exception 69). Keep
 * takes the focus as the question appears, so a keyboard user lands on the
 * answer that changes nothing.
 *
 * Inputs: the question, the doing word, an optional note, what each
 * answer does, and the place's class.
 * Output: the question as a group named by it; its colours come from the
 * place's --ink, --mut, --soft, --acc and --on-acc.
 * Examples (checked on the emulator at 390 px and 1650 px):
 *   the Feed, "…" on your own reply → "Delete for everyone?" "Delete" "Keep"; Keep has the focus
 *   the stay sheet, "Remove"        → "Remove for everyone?" "Remove" "Keep"; "Keep" → the Remove control again
 */
export function ConfirmAsk({ question, yes, note, onYes, onKeep, className = "" }: ConfirmAskProps) {
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => keep.current?.focus({ preventScroll: true }), []);
  return (
    <div className={`ask ${className}`} role="group" aria-label={question}>
      <span>
        {question}
        {note && <small> {note}</small>}
      </span>
      <button type="button" className="ask-yes" onClick={onYes}>
        {yes}
      </button>
      <button type="button" ref={keep} onClick={onKeep}>
        Keep
      </button>
    </div>
  );
}
