/* The Feed's "Feed + text" rule: what words can go as a text (design exception 73). */

/**
 * The line under the bar while the megaphone is on: what Send will do, or
 * why it can't yet (owner, 14 Dec 2026: "say text will go both to feed and
 * phones"; no warning before the friend has done anything).
 * Inputs: words — the message's words, or a poll's question, plain; max — the
 * longest text; pictures — whether the bar holds a picture.
 * Output: { line, blocked } — blocked is true when Send must wait.
 * Examples (textWords.test.ts):
 *   ("", 300, false)  → "Goes to the Feed and everyone's phones.", blocked (nothing to send yet)
 *   ("", 300, true)   → "Add words to text it to phones.", blocked
 *   ("Hi", 300, false) → "Goes to the Feed and everyone's phones.", not blocked
 */
export function textLine(words: string, max: number, pictures: boolean): { line: string; blocked: boolean } {
  const said = words.trim();
  if (!said) return { line: pictures ? "Add words to text it to phones." : "Goes to the Feed and everyone's phones.", blocked: true };
  if (said.length > max) return { line: `A text takes ${max} characters at most; this has ${said.length}.`, blocked: true };
  return { line: "Goes to the Feed and everyone's phones.", blocked: false };
}

/** Why the words cannot go as a text, or null when they can (kept for callers that only need the refusal). */
export function cannotText(words: string, max: number): string | null {
  if (!words.trim()) return "Add words to text it to phones.";
  if (words.trim().length > max) return `A text takes ${max} characters at most; this has ${words.trim().length}.`;
  return null;
}
