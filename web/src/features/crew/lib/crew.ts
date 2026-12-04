import { idFromName } from "../../../lib/ids";
import type { Member, MemberId, Reply } from "../../../types/trip";
import type { Person } from "../api/crew";

/** The longest name the rules accept, in JavaScript characters (an emoji counts two). */
export const MAX_NAME = 24;

/**
 * Whether a friend has joined the trip: their reply is "I'm in" or "Maybe".
 * The trip page shows a friend who has joined the home page (12/2), and
 * anyone else the invitation (12/1): before a reply, while it is on its way,
 * and after "Can't". The trip page and its first paint (app/firstPaint.ts)
 * both ask here.
 * Inputs: member — this device's member record, if it has one.
 * Output: true for the home page; it also tells TypeScript the member is there.
 * Examples (checked on the emulator):
 *   no record (a new device)  → false
 *   reply "maybe"             → true
 *   reply "out" ("Can't")     → false
 */
export function hasJoined(member: Member | null | undefined): member is Member {
  return member !== null && member !== undefined && member.reply !== "out";
}

/** The three replies of screen 12/1, in the mock's words. */
export const REPLIES: Array<{ reply: Reply; label: string; tone: "yes" | "maybe" | "no" }> = [
  { reply: "in", label: "I'm in", tone: "yes" },
  { reply: "maybe", label: "Maybe", tone: "maybe" },
  { reply: "out", label: "Can't", tone: "no" },
];

/**
 * Lists the expected friends who have not replied, in the trip file's
 * order, so the invitation can say "RJ and LC not yet" and the organizer
 * can see who is missing.
 *
 * Inputs: expected — member id to name, from the trip file (may be empty).
 * members — the members who replied.
 * Output: the expected friends with no member record, as { id, name }.
 * Examples (checked by hand; the owner keeps tests to the risky rules):
 *   expected RJ, LC, JD; JD replied  → [RJ, LC]
 *   no expected names                → []
 */
export function notReplied(
  expected: Record<MemberId, string>,
  members: Record<MemberId, Member>,
): Array<{ id: MemberId; name: string }> {
  return Object.entries(expected)
    .filter(([id]) => members[id] === undefined)
    .map(([id, name]) => ({ id, name }));
}

/**
 * How many replied, of how many, for the line under the invitation's
 * buttons (12/1): "6 of 8 replied".
 *
 * Inputs: expected and members, as for notReplied().
 * Output: "6 of 8 replied". With no expected names, "6 replied" (case 8).
 * A friend who joined by typing a name counts in both numbers.
 * Examples (checked by hand):
 *   8 expected, 6 replied   → "6 of 8 replied"
 *   no expected, 6 replied  → "6 replied"
 */
export function repliedLine(expected: Record<MemberId, string>, members: Record<MemberId, Member>): string {
  const replied = Object.keys(members).length;
  if (Object.keys(expected).length === 0) return `${replied} replied`;
  return `${replied} of ${replied + notReplied(expected, members).length} replied`;
}

/** What checkName() says of a new name: the name to save, or why nothing is saved. */
export type NameCheck = { ok: true; name: string } | { ok: false; why: "unchanged" | "empty" | "long" | "taken" };

/**
 * Checks a member's new name before it is saved, so two friends never
 * share one name and a save that changes nothing writes nothing. The rules
 * check only the length; this is the one place that knows the rest.
 *
 * Inputs: typed — the name as typed; memberId — the member renamed;
 * members and expected — the crew, as in notReplied(). Names compare
 * trimmed and without regard to case. A friend who has not replied keeps
 * their name: nobody else may take it.
 * Output: { ok: true, name } with the name trimmed, or { ok: false, why }:
 * "unchanged" (the same name, so close with no write), "empty", "long"
 * (over MAX_NAME) or "taken".
 * Examples (each is a test in crew.test.ts):
 *   RB types "  Robert "              → { ok: true, name: "Robert" }
 *   RB types "RB "                    → { ok: false, why: "unchanged" }
 *   RB types "lc" while LC has not replied → { ok: false, why: "taken" }
 *   RB types "rb"                     → { ok: true, name: "rb" } (only the case changes; RB is not taken by RB)
 */
export function checkName(
  typed: string,
  memberId: MemberId,
  members: Record<MemberId, Member>,
  expected: Record<MemberId, string>,
): NameCheck {
  const name = typed.trim();
  if (name === members[memberId]?.name) return { ok: false, why: "unchanged" };
  if (name.length === 0) return { ok: false, why: "empty" };
  if (name.length > MAX_NAME) return { ok: false, why: "long" };
  const others = [
    ...Object.entries(members).filter(([id]) => id !== memberId).map(([, member]) => member.name),
    ...notReplied(expected, members).map((friend) => friend.name),
  ];
  return others.some((other) => sameName(other, name)) ? { ok: false, why: "taken" } : { ok: true, name };
}

/**
 * Finds who a name typed in the join sheet belongs to. A member's id never
 * changes when the member is renamed, so the id made from a typed name may
 * belong to someone now called something else; the typed name then gets a
 * fresh id, and the renamed friend keeps their place.
 *
 * Inputs: typed — the name as typed, at most MAX_NAME characters once
 * trimmed; members and expected — the crew, as in notReplied().
 * Output: the friend to join as: a member or an expected friend with that
 * name (or that spelling of it), else a new friend with the typed name.
 * Examples (each is a test in crew.test.ts):
 *   "  lc " with LC expected            → { id: "lc", name: "LC" }
 *   "robert" after RB became "Robert"   → { id: "rb", name: "Robert" }
 *   "RB" after RB became "Robert"       → { id: "rb-2", name: "RB" }
 */
export function joinAs(typed: string, members: Record<MemberId, Member>, expected: Record<MemberId, string>): Person {
  const name = typed.trim();
  const member = Object.entries(members).find(([, one]) => sameName(one.name, name));
  if (member) return { id: member[0], name: member[1].name };
  const friend = notReplied(expected, members).find((one) => sameName(one.name, name));
  if (friend) return friend;
  const id = idFromName(name);
  const held = members[id];
  if (!held) return { id, name: expected[id] ?? name };
  // Another spelling of a member's own name ("R.B." for "RB") is still that member.
  if (idFromName(held.name) === id) return { id, name: held.name };
  let n = 2;
  const fresh = () => `${id.slice(0, 37).replace(/-+$/, "")}-${n}`;
  while (members[fresh()] || expected[fresh()]) n++;
  return { id: fresh(), name };
}

/** Whether two names are one name: the same once trimmed, in any case. */
function sameName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
}
