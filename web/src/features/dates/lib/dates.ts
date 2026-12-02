import { seenKey } from "../../../components/confetti";
import type { TripDates } from "../../../components/TripDatesPill";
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
 * The confirmed dates as the flyer's pill shows them, with the key that
 * remembers on one device that it celebrated them: one key per confirm, so
 * the confetti pops again when the organizer confirms anew.
 *
 * Inputs: dates — the trip's dates branch, possibly missing.
 * Output: { from, to, seenKey }, or null when no dates are confirmed.
 * Examples (tests in dates.test.ts):
 *   o1 (13–23 Feb) confirmed at 5 → { from: "2027-02-13", to: "2027-02-23", seenKey: "travel.seen.dates.o1.5" }
 *   o1 removed                    → null
 */
export function confirmedDates(dates: Dates | undefined): TripDates | null {
  const optionId = confirmedOption(dates);
  if (optionId === null) return null;
  const { from, to } = dates!.options![optionId];
  return { from, to, seenKey: seenKey("dates", optionId, dates!.confirmed!.at) };
}
