import { describe, expect, it } from "vitest";
import { plainMarks, readLines, readMarks, tidyQuestion, writeLines, writeMarks } from "./marks";

const plain = { bold: false, italic: false, underline: false };
const bold = { ...plain, bold: true };

// The header examples of marks.ts.
describe("marks", () => {
  it("reads plain text as one piece, and nothing from nothing", () => {
    expect(readMarks("Hi")).toEqual([{ text: "Hi", ...plain }]);
    expect(readMarks("")).toEqual([]);
  });

  it("reads styles, one inside another too, and writes them back", () => {
    const one = [{ text: "Option 1", ...bold }, { text: ": Bali", ...plain }];
    expect(readMarks("<b>Option 1</b>: Bali")).toEqual(one);
    expect(writeMarks(one)).toBe("<b>Option 1</b>: Bali");
    const two = [{ text: "a", ...bold }, { text: "b", ...bold, underline: true }];
    expect(readMarks("<b>a<u>b</u></b>")).toEqual(two);
    expect(readMarks(writeMarks(two))).toEqual(two);
  });

  it("joins neighbours in one style", () => {
    expect(writeMarks([{ text: "a", ...bold }, { text: "b", ...bold }])).toBe("<b>ab</b>");
  });

  it("shows a tag that nothing closes as typed, and never reads asterisks", () => {
    expect(readMarks("1 <b> 2")).toEqual([{ text: "1 <b> 2", ...plain }]);
    expect(readMarks("Don't F**k with **Disco**")).toEqual([{ text: "Don't F**k with **Disco**", ...plain }]);
  });

  it("keeps a tag typed as words as words", () => {
    const typed = writeMarks([{ text: "type <b>x</b>", ...plain }]);
    expect(readMarks(typed)).toEqual([{ text: "type <\u2060b>x<\u2060/b>", ...plain }]);
    expect(writeMarks(readMarks(typed))).toBe(typed);
  });

  it("gives the words alone", () => {
    expect(plainMarks("<b>Option 1</b>: Bali")).toBe("Option 1: Bali");
  });

  it("splits lines, and takes the bullet off a bullet line", () => {
    expect(readLines("Pack:\n• <b>Passport</b>")).toEqual([
      { bullet: false, runs: [{ text: "Pack:", ...plain }] },
      { bullet: true, runs: [{ text: "Passport", ...bold }] },
    ]);
    expect(readLines("a\n\nb").map((line) => line.runs.length)).toEqual([1, 0, 1]);
  });

  it("writes the lines it reads", () => {
    for (const text of ["Pack:\n• <b>Passport</b>", "a\n\nb", "• ", ""]) expect(writeLines(readLines(text))).toBe(text);
  });

  it("takes off lines with no words at the start and end", () => {
    expect(tidyQuestion("\n<b>Pack:</b>\n• Passport\n• ")).toBe("<b>Pack:</b>\n• Passport");
    expect(tidyQuestion("<b> </b>\n• ")).toBe("");
  });
});
