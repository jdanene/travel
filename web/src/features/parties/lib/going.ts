import type { MemberId, Show, Trip } from "../../../types/trip";

/**
 * Who is in for one event, as a row and the show sheet show them: the
 * members who marked it, the first to join the trip first. The shared
 * events page shows no crew, so with no member it is always empty.
 *
 * Inputs: the trip; the event's id; this device's member, or null on the
 * shared page.
 * Output: { id, name } for each member who is in; a member with no name
 * yet shows as their id.
 * Examples (each is a test in going.test.ts):
 *   ka joined before do, both in    → [ka, do]
 *   the same trip, memberId null    → []
 */
export function whoIsIn(trip: Trip, showId: string, memberId: MemberId | null): Array<{ id: string; name: string }> {
  if (memberId === null) return [];
  const members = trip.crew?.members ?? {};
  return Object.keys(trip.parties?.in?.[showId] ?? {})
    .sort((a, b) => (members[a]?.at ?? 0) - (members[b]?.at ?? 0))
    .map((member) => ({ id: member, name: members[member]?.name ?? member }));
}

/**
 * The name of the friend who added an event, for "added by KA". A seeded
 * or found event has no adder, and the shared page names nobody.
 *
 * Inputs: the trip; the event; this device's member, or null on the shared page.
 * Output: the adder's name (their id when they have no name), or undefined.
 * Examples (each is a test in going.test.ts):
 *   an event ka added      → "Kat"
 *   the same, memberId null → undefined
 */
export function adderName(trip: Trip, show: Pick<Show, "addedBy">, memberId: MemberId | null): string | undefined {
  if (!show.addedBy || memberId === null) return undefined;
  return trip.crew?.members?.[show.addedBy]?.name ?? show.addedBy;
}
