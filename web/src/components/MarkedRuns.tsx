import { Fragment, type ReactNode } from "react";
import type { Run } from "../lib/marks";

/**
 * Draws formatted words as their author styled them (lib/marks.ts): each
 * piece in its <b>, <i> and <u>, bold outermost, as MarksField writes them.
 * The words inside are the caller's to draw: the poll's question draws its
 * emoji as pictures and its links as links (QuestionText); the itinerary
 * draws plain text.
 *
 * Inputs: runs — one line's pieces, in order; words — draws one piece's
 * text (the default is the text itself).
 * Output: the pieces, in their styles; nothing for no pieces.
 * Examples (checked on screen, in the Feed's polls and the itinerary):
 *   "Bali" bold, " 6 nights" plain        → <b>Bali</b> 6 nights
 *   "Bali" bold and italic and underlined → <b><i><u>Bali</u></i></b>
 *   [] (a blank line)                     → nothing; the caller keeps the line's height
 */
export function MarkedRuns({ runs, words = (text) => text }: { runs: Run[]; words?: (text: string) => ReactNode }) {
  return (
    <>
      {runs.map((run, at) => {
        let drawn = words(run.text);
        if (run.underline) drawn = <u>{drawn}</u>;
        if (run.italic) drawn = <i>{drawn}</i>;
        if (run.bold) drawn = <b>{drawn}</b>;
        return <Fragment key={at}>{drawn}</Fragment>;
      })}
    </>
  );
}
