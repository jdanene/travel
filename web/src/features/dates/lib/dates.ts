import type { TripDates } from "../../../components/TripDatesStamp";
import { isDay } from "../../../lib/calendar";
import { nights } from "../../../lib/format";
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

/** The longest itinerary, in characters as the browser and the rules count them (an emoji counts two). */
export const ITINERARY_MAX = 1000;

/** What leaving the itinerary's box does: nothing, save these words, or remove the itinerary. */
export type ItineraryChange = { kind: "none" } | { kind: "save"; text: string } | { kind: "remove" };

/**
 * Decides what leaving the itinerary's box does (design exception 67). The
 * words are kept as typed, line by line; only the blank space at the very
 * start and end goes, so a stray return never becomes an empty last line.
 *
 * Inputs: draft — what the box holds; saved — the stored text, "" when
 * there is none.
 * Output: { kind: "none" } when nothing changed (no write), { kind:
 * "remove" } when the box was cleared, or { kind: "save", text }.
 * Examples:
 *   "🌴 Bali (6 nights)\n", saved ""                  → { kind: "save", text: "🌴 Bali (6 nights)" }
 *   "  \n ", saved "🌴 Bali (6 nights)"               → { kind: "remove" }
 *   "🌴 Bali (6 nights)  ", saved "🌴 Bali (6 nights)" → { kind: "none" }
 */
export function checkItinerary(draft: string, saved: string): ItineraryChange {
  const text = draft.trim();
  if (text === saved) return { kind: "none" };
  return text === "" ? { kind: "remove" } : { kind: "save", text };
}

/** A leading emoji: a pictograph with its modifiers and joined parts, or a flag (two regional letters). */
const LEAD_EMOJI = /^(\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier}|‍\p{Extended_Pictographic}️?)*|\p{Regional_Indicator}{2})\s*/u;

/**
 * Splits the itinerary into its lines, each with its leading emoji apart,
 * so the page can hang the emoji and wrap a long line under its words, as
 * the mock draws it (`.m1-plan .ln .e`).
 *
 * Inputs: text — the stored itinerary.
 * Output: one { lead, words } per line, in order; lead is "" for a line
 * that does not start with an emoji, and a blank line is { "", "" }.
 * Examples:
 *   "🌴 Bali (6 nights)\nBangkok"    → [{ lead: "🌴", words: "Bali (6 nights)" }, { lead: "", words: "Bangkok" }]
 *   "🏝️Phuket"                        → [{ lead: "🏝️", words: "Phuket" }]
 *   "16 Feb: Bali"                    → [{ lead: "", words: "16 Feb: Bali" }] (a digit is no emoji)
 */
export function itineraryLines(text: string): Array<{ lead: string; words: string }> {
  return text.split(/\r?\n/).map((line) => {
    const lead = LEAD_EMOJI.exec(line);
    return lead ? { lead: lead[1], words: line.slice(lead[0].length) } : { lead: "", words: line };
  });
}
