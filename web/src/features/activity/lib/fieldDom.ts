import { writeLines, type Line, type Run } from "./marks";

/**
 * The question field's page elements, both ways: drawn from lines, and read
 * back. Reading keeps only words, bold, italic, underline and bullets, so
 * whatever a browser, a paste or a drop leaves in the field, nothing else
 * is ever stored.
 */

const BLOCKS = new Set(["DIV", "P", "UL", "OL", "LI"]);

/**
 * Draws lines as the field holds them: a <div> a line, bullets in a <ul>.
 * Words go in as text, never as HTML.
 *
 * Inputs: the lines. Output: the elements, ready to put in the field.
 * Examples (checked on screen): "Pack:" then the bullet "Passport" → <div>Pack:</div><ul><li>Passport</li></ul>
 */
export function drawLines(lines: Line[]): DocumentFragment {
  const drawn = document.createDocumentFragment();
  for (const line of lines) {
    const row = document.createElement(line.bullet ? "li" : "div");
    for (const run of line.runs) row.append(drawRun(run));
    // An empty line needs a <br> to have any height.
    if (line.runs.length === 0) row.append(document.createElement("br"));
    if (!line.bullet) drawn.append(row);
    else if (drawn.lastElementChild?.tagName === "UL") drawn.lastElementChild.append(row);
    else drawn.append(document.createElement("ul")), drawn.lastElementChild!.append(row);
  }
  return drawn;
}

/** One piece as text inside its <b>, <i> and <u>. */
function drawRun(run: Run): Node {
  let drawn: Node = document.createTextNode(run.text);
  for (const [on, tag] of [[run.underline, "u"], [run.italic, "i"], [run.bold, "b"]] as const) {
    if (!on) continue;
    const around = document.createElement(tag);
    around.append(drawn);
    drawn = around;
  }
  return drawn;
}

/**
 * Reads the field as the text to store.
 *
 * Inputs: the field's element, in whatever shape the browser's editing left it.
 * Output: the text; "" for an empty field.
 * Examples (checked on screen, in Chrome and on an iPhone):
 *   <div>Pack:</div><ul><li><b>Passport</b></li></ul> → "Pack:\n• <b>Passport</b>"
 *   Hi<div><br></div><div>there</div>                 → "Hi\n\nthere"
 */
export function readField(field: Node): string {
  const lines: Line[] = [];
  // The line being read; null before the next one starts.
  let line: Line | null = null;
  // True from a bullet's start until its first line has started.
  let bullet = false;
  const start = (): Line => {
    if (line) return line;
    line = { bullet, runs: [] };
    bullet = false;
    lines.push(line);
    return line;
  };

  const read = (node: Node, style: Omit<Run, "text">) => {
    if (node instanceof Text) {
      // A browser may type a no-break space to keep it from collapsing.
      node.data.replace(/\u00a0/g, " ").split("\n").forEach((text, at) => {
        if (at > 0) line = null;
        if (text || at > 0) start();
        if (text) start().runs.push({ text, ...style });
      });
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    if (node.tagName === "BR") {
      start();
      line = null;
      return;
    }
    const block = BLOCKS.has(node.tagName);
    if (block) line = null;
    if (node.tagName === "LI") bullet = true;
    const own = styleOf(node, style);
    node.childNodes.forEach((child) => read(child, own));
    // A bullet with nothing in it is still a line.
    if (node.tagName === "LI" && bullet) start();
    if (block) line = null;
  };

  field.childNodes.forEach((child) => read(child, { bold: false, italic: false, underline: false }));
  return writeLines(lines);
}

/** An element's styles: its parent's, plus its tag's, or those a browser wrote as CSS instead. */
function styleOf(node: HTMLElement, parent: Omit<Run, "text">): Omit<Run, "text"> {
  const { fontWeight, fontStyle, textDecorationLine, textDecoration } = node.style;
  const tag = node.tagName;
  return {
    bold: fontWeight ? fontWeight === "bold" || Number(fontWeight) >= 600 : parent.bold || tag === "B" || tag === "STRONG",
    italic: fontStyle ? fontStyle === "italic" : parent.italic || tag === "I" || tag === "EM",
    underline: parent.underline || tag === "U" || (textDecorationLine || textDecoration).includes("underline"),
  };
}
