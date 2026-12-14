/* The Feed's "Feed + text" rule: what words can go as a text (design exception 73). */

/**
 * Says why the words cannot go as a text, or null when they can.
 * Inputs: words — the message's words, or a poll's question, plain; max — the longest text (lib/texts.ts, max).
 * Output: one line, or null.
 * Examples (textWords.test.ts): ("", 300) → "A text needs words. Add some, or choose Feed only."; ("Hi", 300) → null
 */
export function cannotText(words: string, max: number): string | null {
  if (!words.trim()) return "A text needs words. Add some, or choose Feed only.";
  if (words.trim().length > max) return `A text takes ${max} characters at most; this has ${words.trim().length}.`;
  return null;
}
