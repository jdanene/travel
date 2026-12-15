import { activityLine } from "../../../lib/activity";
import { write, type WriteResult } from "../../../lib/db";
import { newPlaceId } from "../../../lib/ids";
import * as paths from "../../../lib/paths";
import type { MemberId, StayOption } from "../../../types/trip";
import { stayLineText } from "../lib/stay";

/**
 * Adds a stay option under its id, with its Activity line in the same
 * write. The rules refuse a second write to the same id, so when two friends add one listing at once the first keeps
 * "added by" and the second is told it is a duplicate (case 17). The line
 * keeps where the stay is, its name, its nights and its price per guest
 * (stayLineText), so the Feed says what a friend needs (exception 62).
 * Inputs: the trip, the stay id (stayId()), and the option.
 * Output: the write result; "refused" here means the listing is already there.
 * Examples (checked on the emulator): RB adds an Airbnb room → a new card on every phone; the Feed: "RB added a stay in Kuta: Luxury 4BR … · 15–22 Feb · $428 each"
 */
export function addStay(tripId: string, id: string, option: StayOption): Promise<WriteResult> {
  const line = activityLine(tripId, { kind: "stay-added", by: option.addedBy, text: stayLineText(option), ref: id });
  return write({ [paths.stayOption(tripId, id)]: option, ...line });
}

/**
 * Sets or clears this member's heart. It shows at once and sends when the
 * connection allows; a refusal flips it back (case 19).
 * Inputs: the trip, the stay, the member, and whether the heart is on.
 * Output: the write result.
 * Examples (checked on the emulator): a tap on an empty heart → the count goes up by one everywhere
 */
export function setHeart(tripId: string, id: string, memberId: MemberId, on: boolean): Promise<WriteResult> {
  return write({ [paths.heart(tripId, id, memberId)]: on ? true : null });
}

/**
 * Locks in one stay (design exception 65; owner, 3 Dec 2026: "the admin
 * should be able to lock in the choice"), with its Activity line in the
 * same write. Other locks in its bucket of city and nights stay: a bucket
 * may hold a 3-bedroom villa and a second place, both locked in (design
 * exception 75). The same write clears a lock or an older confirm left on
 * a stay that is gone (staleLocks), and sets lockRev one higher than the
 * organizer's page saw it: when two organizers lock at once, the first
 * wins and the rules refuse the second, whose page then shows the first's
 * lock and "This was not saved." (case 20).
 *
 * Inputs: the trip, the stay, its name (the Feed line's words), the
 *   organizer's member, what to clear, and the lockRev the page holds.
 * Output: the write result; "refused" when another organizer changed a
 *   lock first, or this device is no organizer.
 * Examples (checked on the emulator): "Lock in" on the Haad Rin stay → "Locked in" on its card and its bucket's row on
 *   every phone; the Feed: "Dom locked in the stay: Beachfront Bungalow on Haad Rin Sunrise Beach"
 *   (14 Dec 2026) "Lock in" on a second Bali stay → both cards "Locked in", the row "2 locked in"
 */
export function confirmStay(
  tripId: string,
  id: string,
  name: string,
  by: MemberId,
  { unlock, unconfirm }: { unlock: string[]; unconfirm: string[] },
  rev: number | undefined,
): Promise<WriteResult> {
  return write({
    [paths.stayLock(tripId, id)]: { by, at: Date.now() },
    ...Object.fromEntries(unlock.map((other) => [paths.stayLock(tripId, other), null])),
    ...Object.fromEntries(unconfirm.map((destination) => [paths.stayConfirmed(tripId, destination), null])),
    [paths.stayLockRev(tripId)]: (rev ?? 0) + 1,
    ...activityLine(tripId, { kind: "stay-confirmed", by, text: name, ref: id }),
  });
}

/**
 * Undoes the lock on one stay ("Change"), and an older per-destination
 * confirm that names it. Only an organizer may; lockRev goes one higher,
 * as for a lock.
 *
 * Inputs: the trip, the stay, the destinations whose older confirm names it, and the lockRev the page holds.
 * Output: the write result.
 * Examples (checked on the emulator): "Change" under "Locked in" → the stay is open to a lock again; another stay locked in its bucket stays locked (14 Dec 2026)
 */
export function undoStay(tripId: string, id: string, unconfirm: string[], rev: number | undefined): Promise<WriteResult> {
  return write({
    [paths.stayLock(tripId, id)]: null,
    ...Object.fromEntries(unconfirm.map((destination) => [paths.stayConfirmed(tripId, destination), null])),
    [paths.stayLockRev(tripId)]: (rev ?? 0) + 1,
  });
}

/**
 * Removes a stay with its hearts and its "Unavailable" mark in one write (design exception 69; owner,
 * 9 Dec 2026: "i should be able to remove a airbnb listing"). Its Feed line
 * stays as history and no new line is written. The rules let its adder or
 * an organizer remove a stay that is not locked in; the page offers it to
 * them alone. The same listing may be added again later.
 *
 * Inputs: the trip and the stay.
 * Output: the write result; "refused" when this member may not remove it,
 *   or an organizer locked it in first.
 * Examples (checked on the emulator): RB removes the Seminyak stay → its card, its hearts and, with no other stay, its
 *   bucket leave every phone; the Feed still reads "RB added a stay in Seminyak: …"
 */
export function removeStay(tripId: string, id: string): Promise<WriteResult> {
  return write({ [paths.stayOption(tripId, id)]: null, [paths.stayHearts(tripId, id)]: null, [paths.stayUnavailable(tripId, id)]: null });
}

/**
 * Saves an edit of a stay, field by field, so a field this friend did not
 * touch keeps a change another friend made meanwhile (design exception
 * 72; owner, 13 Dec 2026: "should be able to edit a listering"). A new
 * price keeps the one it replaces in the stay's own history, in the same
 * write: when two friends change the price at once, the first saves and
 * the rules refuse the second, whose history entry names a price that is
 * no longer there. No Feed line is written.
 *
 * Inputs: the trip, the stay, the changes (stayChanges(); a cleared field
 *   is null), the stay's price as this page holds it now (undefined for
 *   none), and the editor's member.
 * Output: the write result; ok at once with nothing written when nothing
 *   changed; "refused" when the stay was removed or locked in meanwhile, or
 *   its price changed first on another phone.
 * Examples (checked on the emulator):
 *   the Kuta stay, price $3,429 → $3,600 → the card reads "$3,600 total" and "was $3,429" on every phone;
 *     the sheet "Was $3,429 · changed 13 Dec by DO"
 *   the nights 15–22 Feb → 16–20 Feb → the card moves into the bucket of those nights
 */
export function editStay(tripId: string, id: string, changes: Record<string, string | number | null>, priceNow: number | undefined, by: MemberId): Promise<WriteResult> {
  if (Object.keys(changes).length === 0) return Promise.resolve({ ok: true });
  const option = paths.stayOption(tripId, id);
  const history = "price" in changes ? { [`${option}/priceWas/${newPlaceId()}`]: { ...(priceNow ? { price: priceNow } : {}), by, at: Date.now() } } : {};
  return write({ ...Object.fromEntries(Object.entries(changes).map(([field, value]) => [`${option}/${field}`, value])), ...history });
}

/**
 * Marks a stay "Unavailable" for its nights, or takes the mark off ("Still
 * available"). Any friend may: the app cannot read Airbnb's calendar, so
 * the friend who checked it says so (design exception 72; owner, 13 Dec
 * 2026: "we should also be able to say if its unvavialble"). No Feed line.
 *
 * Inputs: the trip, the stay, this member, and whether to mark it.
 * Output: the write result; "refused" when the stay was removed meanwhile.
 * Examples (checked on the emulator): "Mark unavailable" → the card reads "Unavailable" on every phone; "Still available" → it goes
 */
export function setUnavailable(tripId: string, id: string, by: MemberId, on: boolean): Promise<WriteResult> {
  return write({ [paths.stayUnavailable(tripId, id)]: on ? { by, at: Date.now() } : null });
}
