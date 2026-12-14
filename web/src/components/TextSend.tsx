import type { ReactNode } from "react";
import { INTRO_NOTE, refusalWords, worstCost, type TextResult } from "../lib/texts";
import "./TextSend.css";

const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;

/**
 * The step before a paid text goes (design exception 73): how many people
 * get it, the most it can cost, and optionally who and the text as a
 * friend will read it; then the send button and Back. The organizer's
 * "Text the crew" sheet and the Feed's "Feed + text" both draw it.
 *
 * Inputs: count; names — who gets it, when the caller shows them; preview —
 * the whole text, when the caller has not shown it yet; sending — true once
 * Send is pressed (the button turns "Sending…" and takes no second press);
 * sendLabel — the button's words while not sending; onSend; onBack.
 * Output: the confirm view.
 * Examples (checked on the emulator):
 *   count 2, names "LC, RB"            → "Text 2 people?", "At most $0.30: …", "LC, RB", "Send 2 texts", "Back"
 *   count 6, preview, "Post and text"  → the grey bubble under the cost line; the button reads "Post and text 6 people"
 */
export function TextConfirm({ count, names, preview, sending, sendLabel, onSend, onBack }: {
  count: number;
  names?: string;
  preview?: string;
  sending: boolean;
  sendLabel: string;
  onSend: () => void;
  onBack: () => void;
}) {
  return (
    <div className="text-crew text-confirm">
      <p className="text-confirm-big">Text {people(count)}?</p>
      <p className="sub">At most {worstCost(count)}: AWS refuses any text that costs more than $0.15. A sent text can't be taken back.</p>
      {names !== undefined && <p className="cap text-names">{names}</p>}
      {preview !== undefined && <p className="text-bubble">{preview}</p>}
      {preview !== undefined && <p className="cap text-intro">{INTRO_NOTE}</p>}
      <button type="button" className="btn" disabled={sending} aria-busy={sending} onClick={() => !sending && onSend()}>
        {sending ? "Sending…" : sendLabel}
      </button>
      {!sending && (
        <button type="button" className="btn sec" onClick={onBack}>
          Back
        </button>
      )}
    </div>
  );
}

/**
 * The results of one send: a summary line, one row per person (Sent, Not
 * sent with AWS's reason in plain words, or Not confirmed), and the trip's
 * texts so far today; the caller's buttons follow.
 *
 * Inputs: results and textsToday from the sender; nameOf; children — the buttons.
 * Output: the results view.
 * Examples (checked on the emulator): 2 sent, 1 refused STOP → "2 sent · 1 not sent", "Not sent · Replied STOP"
 */
export function TextResults({ results, textsToday, nameOf, children }: {
  results: TextResult[];
  textsToday: number;
  nameOf: (id: string) => string;
  children: ReactNode;
}) {
  const { sent, failed, unknown } = tally(results);
  return (
    <div className="text-crew">
      <p className="text-confirm-big" role="status">
        {sent} sent{failed > 0 && ` · ${failed} not sent`}
        {unknown > 0 && ` · ${unknown} not confirmed`}
      </p>
      <ul className="text-results">
        {results.map((r) => (
          <li key={r.memberId}>
            <b>{nameOf(r.memberId)}</b>
            <span className={`text-status ${r.status}`}>
              {r.status === "sent" ? "Sent" : r.status === "refused" ? `Not sent · ${refusalWords(r.reason)}` : "Not confirmed · it may have gone"}
            </span>
          </li>
        ))}
      </ul>
      <p className="cap">{textsToday} of 5 texts sent today</p>
      {children}
    </div>
  );
}

/** How many of a send's texts went, were refused, and are not confirmed. */
export function tally(results: TextResult[]): { sent: number; failed: number; unknown: number } {
  const sent = results.filter((r) => r.status === "sent").length;
  const failed = results.filter((r) => r.status === "refused").length;
  return { sent, failed, unknown: results.length - sent - failed };
}
