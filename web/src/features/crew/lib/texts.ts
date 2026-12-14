import type { Member, MemberId } from "../../../types/trip";
import type { Audience } from "../../../lib/texts";

/**
 * The rules of "Text the crew" that the organizer's sheet shows before a
 * send. The sender (services/travel-texts/blast.mjs) holds the same rules
 * and decides; these copies only draw the preview and the count, so a
 * change here must be made there too. The sender's copies carry the tests;
 * the examples here were checked by hand in the sheet.
 */

export const AUDIENCES: Array<{ audience: Audience; label: string }> = [
  { audience: "all", label: "Everyone with a number" },
  { audience: "in", label: "I'm in" },
  { audience: "maybe", label: "Maybe" },
];

/**
 * Picks who gets a text: the members with a number, by reply. A number
 * whose member record is gone still counts for "Everyone".
 *
 * Inputs: audience; phones — member id to { e164 } (the organizer's read);
 * members — the crew's member records.
 * Output: the member ids, in name order.
 * Examples (checked by hand):
 *   recipients("all", { rb: …, lc: … }, { rb: in, lc: maybe })    → ["lc", "rb"]
 *   recipients("maybe", { rb: …, lc: … }, { rb: in, lc: maybe })  → ["lc"]
 *   recipients("in", { rb: … }, {})                              → []   (no reply on record, so not "I'm in")
 */
export function recipients(audience: Audience, phones: Record<MemberId, unknown>, members: Record<MemberId, Member>): MemberId[] {
  return Object.keys(phones)
    .filter((id) => audience === "all" || members[id]?.reply === audience)
    .sort((a, b) => (members[a]?.name ?? a).localeCompare(members[b]?.name ?? b));
}

