/*
 * Formatted words as stored: a poll's question and the itinerary (exception 67)
 * keep bold, italic, underline and bullets in the text itself. MarksField writes
 * them; MarkedRuns and the poll's QuestionText draw them.
 */

/** A piece of formatted words in one style. */
export interface Run {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

/** What starts a bullet line, in the field and as stored. */
export const BULLET = "• ";

const STYLES = { b: "bold", i: "italic", u: "underline" } as const;
const TAGS = Object.keys(STYLES) as Array<keyof typeof STYLES>;

/**
 * Reads the styles in formatted words (owner, 1 Dec 2026, of a poll's
 * question: bold, italic, underline and bullets, "thats the only formatting
 * we need"; the itinerary has the same). They are
 * stored in the text as <b>, <i> and <u> pairs. Only these tags are read,
 * and only in pairs, so the page never draws other HTML and a "<b>" that
 * nothing closes is shown as typed. A word such as "F**k" is never a style.
 *
 * Inputs: text — the words as stored.
 * Output: its pieces in order, each with its styles; none for "".
 * Examples (each is a test in marks.test.ts):
 *   "Hi"                      → one plain piece
 *   "<b>Option 1</b>: Bali"   → "Option 1" bold, ": Bali" plain
 *   "<b>a<u>b</u></b>"        → "a" bold, "b" bold and underlined
 *   "1 <b> 2"                 → one plain piece, as typed
 */
export function readMarks(text: string): Run[] {
  const on = { bold: false, italic: false, underline: false };
  const runs: Run[] = [];
  let from = 0;
  const take = (to: number) => {
    if (to > from) runs.push({ text: text.slice(from, to), ...on });
  };
  for (const found of text.matchAll(/<(\/?)([biu])>/g)) {
    const tag = found[2] as keyof typeof STYLES;
    const opens = found[1] === "";
    const at = found.index!;
    if (opens ? on[STYLES[tag]] || !text.includes(`</${tag}>`, at) : !on[STYLES[tag]]) continue;
    take(at);
    on[STYLES[tag]] = opens;
    from = at + found[0].length;
  }
  take(text.length);
  return runs;
}

/**
 * Writes pieces as the text readMarks() reads, with neighbours in the same
 * style joined. A tag somebody typed as words gets an invisible word joiner
 * (U+2060) after its "<", so it stays words.
 *
 * Inputs: runs, in order. Output: the text to store.
 * Examples (each is a test in marks.test.ts):
 *   "Option 1" bold, ": Bali" plain  → "<b>Option 1</b>: Bali"
 *   "a" bold, "b" bold               → "<b>ab</b>"
 *   "type <b>x</b>" plain            → "type <\u2060b>x<\u2060/b>", read back as one plain piece
 */
export function writeMarks(runs: Run[]): string {
  const joined: Run[] = [];
  for (const run of runs) {
    const last = joined.at(-1);
    if (last && TAGS.every((tag) => last[STYLES[tag]] === run[STYLES[tag]])) last.text += run.text;
    else if (run.text) joined.push({ ...run });
  }
  return joined
    .map((run) => {
      const tags = TAGS.filter((tag) => run[STYLES[tag]]);
      return tags.map((tag) => `<${tag}>`).join("") + run.text.replace(/<(?=\/?[biu]>)/g, "<\u2060") + tags.reverse().map((tag) => `</${tag}>`).join("");
    })
    .join("");
}

/**
 * The words alone, for a place that draws no styles (a link's preview, a
 * share sheet) and to tell whether there are any words.
 *
 * Inputs: the stored text. Output: the text with no style tags.
 * Examples (each is a test in marks.test.ts): "<b>Option 1</b>: Bali" → "Option 1: Bali"
 */
export function plainMarks(text: string): string {
  return readMarks(text)
    .map((run) => run.text)
    .join("");
}

/** One line of formatted words: its pieces, without the bullet that started it. */
export interface Line {
  bullet: boolean;
  runs: Run[];
}

/**
 * Splits formatted words into lines, so a bullet's second row can line up under
 * its first word.
 *
 * Inputs: the stored text. Output: its lines in order; a blank line has no pieces.
 * Examples (each is a test in marks.test.ts):
 *   "Pack:\n• <b>Passport</b>" → "Pack:", then a bullet line with "Passport" bold
 *   "a\n\nb"                  → "a", a blank line, "b"
 */
export function readLines(text: string): Line[] {
  const lines: Line[] = [{ bullet: false, runs: [] }];
  for (const run of readMarks(text))
    run.text.split("\n").forEach((part, at) => {
      if (at > 0) lines.push({ bullet: false, runs: [] });
      if (part) lines.at(-1)!.runs.push({ ...run, text: part });
    });
  for (const line of lines) {
    const start = line.runs[0];
    if (!start?.text.startsWith(BULLET)) continue;
    line.bullet = true;
    start.text = start.text.slice(BULLET.length);
    if (!start.text) line.runs.shift();
  }
  return lines;
}

/**
 * Writes lines as the text readLines() reads.
 *
 * Inputs: the lines, in order. Output: the text to store.
 * Examples (each is a test in marks.test.ts):
 *   "Pack:", then a bullet line with "Passport" bold → "Pack:\n• <b>Passport</b>"
 */
export function writeLines(lines: Line[]): string {
  return lines.map((line) => (line.bullet ? BULLET : "") + writeMarks(line.runs)).join("\n");
}

/**
 * Takes off the lines with no words at the start and end of formatted
 * words, such as the empty bullet left after the last one, before they are
 * stored. Words with none at all, however styled, are "".
 *
 * Inputs: the text as typed. Output: the text to store.
 * Examples (each is a test in marks.test.ts):
 *   "\n<b>Pack:</b>\n• Passport\n• " → "<b>Pack:</b>\n• Passport"
 *   "<b> </b>\n• "                   → ""
 */
export function tidyMarks(text: string): string {
  const lines = readLines(text);
  const worded = lines.map((line) => line.runs.some((run) => run.text.trim() !== ""));
  return writeLines(lines.slice(Math.max(0, worded.indexOf(true)), worded.lastIndexOf(true) + 1)).trim();
}
