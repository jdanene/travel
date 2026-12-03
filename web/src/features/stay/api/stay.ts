import { activityLine } from "../../../lib/activity";
import { write, type WriteResult } from "../../../lib/db";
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
 * Locks in one stay for its bucket of city and nights (design exception
 * 65; owner, 3 Dec 2026: "the admin should be able to lock in the
 * choice"), with its Activity line in the same write. The same write
 * clears every other lock in the bucket, and every older per-destination
 * confirm in it (lockClears), and sets lockRev one higher than the
 * organizer's page saw it: when two organizers lock at once, the first
 * wins and the rules refuse the second, whose page then shows the first's
 * lock (case 20).
 *
 * Inputs: the trip, the stay, its name (the Feed line's words), the
 *   organizer's member, what to clear, and the lockRev the page holds.
 * Output: the write result; "refused" when another organizer changed a
 *   lock first, or this device is no organizer.
 * Examples (checked on the emulator): "Lock in" on the Haad Rin stay → "Locked in" on its card and its bucket's row on
 *   every phone; the Feed: "Dom locked in the stay: Beachfront Bungalow on Haad Rin Sunrise Beach"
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
 * Examples (checked on the emulator): "Change" under "Locked in" → the stay and its bucket are open to a lock again
 */
export function undoStay(tripId: string, id: string, unconfirm: string[], rev: number | undefined): Promise<WriteResult> {
  return write({
    [paths.stayLock(tripId, id)]: null,
    ...Object.fromEntries(unconfirm.map((destination) => [paths.stayConfirmed(tripId, destination), null])),
    [paths.stayLockRev(tripId)]: (rev ?? 0) + 1,
  });
}
