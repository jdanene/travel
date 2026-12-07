import type { TripDates } from "../../../components/TripDatesStamp";
import { isDay } from "../../../lib/calendar";
import { nights } from "../../../lib/format";
import { readLines, tidyMarks, type Run } from "../../../lib/marks";
import type { Answer, DateOption, Dates, Member, MemberId } from "../../../types/trip";

const ANSWERS: readonly Answer[] = ["yes", "maybe", "no"];
const isAnswer = (value: unknown): value is Answer => ANSWERS.includes(value as Answer);

export interface OptionSummary {
  nights: number;
  yes: number;
  maybe: number;
  no: number;
}

/**
 * The line under a date option (20/2): how many nights, and how many said
 * yes, maybe and no. An answer with a wrong value counts nowhere (case 13).
 *
 * Inputs: option — its two days; answers — member id to answer, for this
 * option only (may be empty).
 * Output: { nights, yes, maybe, no }.
 * Examples (tests in dates.test.ts):
 *   13–23 Feb, 2 yes, 1 maybe, 1 no   → { nights: 10, yes: 2, maybe: 1, no: 1 }
 *   an answer of "perhaps"            → not counted
 */
export function summary(option: DateOption, answers: Record<MemberId, Answer> = {}): OptionSummary {
  const counts = { nights: nights(option.from, option.to), yes: 0, maybe: 0, no: 0 };
  for (const answer of Object.values(answers)) if (isAnswer(answer)) counts[answer] += 1;
  return counts;
}

/**
 * The option that carries "Most yes" (20/2), so the crew sees where the
 * votes lean. A tie, or no yes at all, marks nothing (case 6 of Trip 7).
 *
 * Inputs: options — id to option; answers — option id to its answers.
 * Answers for an option that no longer exists are ignored (case 13).
 * Output: the option id, or null.
 * Examples (tests in dates.test.ts):
 *   a: 2 yes, b: 1 yes  → "a"
 *   a: 1 yes, b: 1 yes  → null
 */
export function mostYes(options: Record<string, DateOption>, answers: Record<string, Record<MemberId, Answer>> = {}): string | null {
  let best: string | null = null;
  let bestCount = 0;
  let tied = false;
  for (const id of Object.keys(options)) {
    const count = summary(options[id], answers[id]).yes;
    if (count > bestCount) [best, bestCount, tied] = [id, count, false];
    else if (count === bestCount && count > 0) tied = true;
  }
  return tied ? null : best;
}

/**
 * Who has not answered any date option yet: members who replied, then the
 * expected friends who have not replied at all. A friend who can't make it
 * is not asked (case 8). The organizer reads it as "3 have not answered".
 *
 * Inputs: expected — id to name from the trip file; members — who replied;
 * options and answers, as for mostYes().
 * Output: { id, name } in that order.
 * Examples (tests in dates.test.ts):
 *   JD answered, SN did not, LC never replied  → [SN, LC]
 *   RB can't make it                           → []
 */
export function notAnswered(
  expected: Record<MemberId, string>,
  members: Record<MemberId, Member>,
  options: Record<string, DateOption>,
  answers: Record<string, Record<MemberId, Answer>> = {},
): Array<{ id: MemberId; name: string }> {
  const answered = (id: MemberId) => Object.keys(options).some((optionId) => isAnswer(answers[optionId]?.[id]));
  const fromMembers = Object.entries(members)
    .filter(([id, member]) => member.reply !== "out" && !answered(id))
    .map(([id, member]) => ({ id, name: member.name }));
  const fromExpected = Object.entries(expected)
    .filter(([id]) => members[id] === undefined)
    .map(([id, name]) => ({ id, name }));
  return [...fromMembers, ...fromExpected];
}

/**
 * Checks the two days of "Add dates" before anything is written, and says
 * what is missing next to the field, so the picked days stay. Any real day
 * of any month and year is allowed (owner, 24 Nov 2026: "don't restrict
 * the calendar").
 *
 * Inputs: draft — the two days, "YYYY-MM-DD" or empty.
 * Output: a reason per wrong field; empty when the dates can be added.
 * Examples (tests in dates.test.ts):
 *   13–23 Feb              → {}
 *   To 10 Feb, From 13 Feb → { to: "Pick a day on or after From." }
 */
export function checkDates(draft: { from: string; to: string }): Partial<Record<"from" | "to", string>> {
  const found: Partial<Record<"from" | "to", string>> = {};
  if (!isDay(draft.from)) found.from = "Pick a day.";
  if (!isDay(draft.to)) found.to = "Pick a day.";
  else if (!found.from && draft.to < draft.from) found.to = "Pick a day on or after From.";
  return found;
}

/**
 * The confirmed option, when the confirm still names an option that exists.
 * A confirm whose option was removed counts as none, so the crew votes
 * again (as datesSettled() on the home page).
 *
 * Inputs: dates — the trip's dates branch, possibly missing.
 * Output: the option's id, or null.
 * Examples (tests in dates.test.ts):
 *   confirmed o1, o1 listed  → "o1"
 *   confirmed o1, o1 removed → null
 */
export function confirmedOption(dates: Dates | undefined): string | null {
  const optionId = dates?.confirmed?.optionId;
  return optionId !== undefined && dates?.options?.[optionId] !== undefined ? optionId : null;
}

/**
 * The confirmed dates as the flyer's pill shows them.
 *
 * Inputs: dates — the trip's dates branch, possibly missing.
 * Output: { from, to }, or null when no dates are confirmed.
 * Examples (tests in dates.test.ts):
 *   o1 (13–23 Feb) confirmed → { from: "2027-02-13", to: "2027-02-23" }
 *   o1 removed               → null
 */
export function confirmedDates(dates: Dates | undefined): TripDates | null {
  const optionId = confirmedOption(dates);
  if (optionId === null) return null;
  const { from, to } = dates!.options![optionId];
  return { from, to };
}

/** The longest itinerary's words, in characters as the browser counts them (an emoji counts two); the styles do not count. */
export const ITINERARY_MAX = 1000;
/** The longest itinerary as stored, its styles' tags included (lib/marks.ts); database.rules.json holds the same, as a poll's question does. */
export const ITINERARY_STORED_MAX = 2000;

/** What leaving the itinerary's box does: nothing, save these words, or remove the itinerary. */
export type ItineraryChange = { kind: "none" } | { kind: "save"; text: string } | { kind: "remove" };

/**
 * Decides what leaving the itinerary's box does (design exception 67). The
 * words are kept as typed, line by line, with their bold, italic, underline
 * and bullets; they are tidied as a poll's question is (tidyMarks), so the
 * blank lines and space at the very start and end go and a stray return
 * never becomes an empty last line.
 *
 * Inputs: draft — what the box holds, as MarksField reads it; saved — the
 * stored text, "" when there is none.
 * Output: { kind: "none" } when nothing changed (no write), { kind:
 * "remove" } when the box was cleared or holds styles with no words, or
 * { kind: "save", text }.
 * Examples:
 *   "🌴 <b>Bali</b> (6 nights)\n", saved ""               → { kind: "save", text: "🌴 <b>Bali</b> (6 nights)" }
 *   "  \n <b> </b>", saved "🌴 Bali (6 nights)"            → { kind: "remove" }
 *   "🌴 Bali (6 nights)  ", saved "🌴 Bali (6 nights)"      → { kind: "none" }
 */
export function checkItinerary(draft: string, saved: string): ItineraryChange {
  const text = tidyMarks(draft);
  if (text === tidyMarks(saved)) return { kind: "none" };
  return text === "" ? { kind: "remove" } : { kind: "save", text };
}

/** A leading emoji: a pictograph with its modifiers and joined parts, or a flag (two regional letters). */
const LEAD_EMOJI = /^(\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic}\uFE0F?)*|\p{Regional_Indicator}{2})\s*/u;

/** The bullet a bulleted line hangs in the emoji's column. */
export const ITINERARY_BULLET = "•";

/** One line of the itinerary as the page draws it: what leads it, its dates part, and the words after. */
export interface ItineraryLine {
  /** The line's first emoji, "•" for a bullet, or "". */
  lead: string;
  /** The words before the line's first ": ", drawn heavier (the owner's font pick); none when it has no ": ". */
  dates: Run[];
  /** The rest of the line from that ": ", or all of it. */
  runs: Run[];
}

/**
 * Splits the itinerary into its lines, each with what leads it and its
 * dates part apart, so the page can hang the lead, wrap a long line under
 * its words, and set the dates heavier, as the mock draws it
 * (`.m1-plan .ln .e`, `.d`). A line leads with its first emoji, or with a
 * bullet when it is one; a style around that emoji stays on the words
 * after it. The dates part is the words before the first ": ".
 *
 * Inputs: text — the stored itinerary, plain or with styles (lib/marks.ts).
 * Output: one ItineraryLine per line, in order; a blank line is { "", [], [] }.
 * Examples:
 *   "🌴 Tue Feb 16 – Mon Feb 22: Bali" → [{ lead: "🌴", dates: ["Tue Feb 16 – Mon Feb 22"], runs: [": Bali"] }]
 *   "<b>🏝️ Phuket</b> beach"            → [{ lead: "🏝️", dates: [], runs: ["Phuket" bold, " beach"] }]
 *   "• Pack\n16 Feb: Bali"             → [{ lead: "•", dates: [], runs: ["Pack"] }, { lead: "", dates: ["16 Feb"], runs: [": Bali"] }] (a digit is no emoji)
 */
export function itineraryLines(text: string): ItineraryLine[] {
  return readLines(text).map(({ bullet, runs }) => {
    if (bullet) return { lead: ITINERARY_BULLET, ...splitDates(runs) };
    const lead = runs.length ? LEAD_EMOJI.exec(runs[0].text) : null;
    if (!lead) return { lead: "", ...splitDates(runs) };
    // The words start after the emoji and any space after it, even when a style begins in that space.
    const rest = [{ ...runs[0], text: runs[0].text.slice(lead[0].length) }, ...runs.slice(1)];
    while (rest.length && !rest[0].text.trimStart()) rest.shift();
    if (rest.length) rest[0] = { ...rest[0], text: rest[0].text.trimStart() };
    return { lead: lead[1], ...splitDates(rest) };
  });
}

/** Cuts a line's pieces at its first ": ", even inside a styled piece; with none, every piece is in runs. */
function splitDates(runs: Run[]): { dates: Run[]; runs: Run[] } {
  const cut = runs.map((run) => run.text).join("").indexOf(": ");
  if (cut < 0) return { dates: [], runs };
  const dates: Run[] = [];
  const after: Run[] = [];
  let at = 0;
  for (const run of runs) {
    const end = at + run.text.length;
    if (end <= cut) dates.push(run);
    else if (at >= cut) after.push(run);
    else {
      dates.push({ ...run, text: run.text.slice(0, cut - at) });
      after.push({ ...run, text: run.text.slice(cut - at) });
    }
    at = end;
  }
  return { dates, runs: after };
}
