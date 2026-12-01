/** Where this tab keeps the poll a visitor was reading when they went to join the trip. */
const key = (tripId: string) => `travel.poll.${tripId}`;

/**
 * Remembers the poll a visitor is leaving to join the trip, so the join
 * brings them back to vote on it and not to the home page (owner, 1 Dec
 * 2026: "i want to share the poll stand alone"). It stays in this tab, through
 * the splash and the invitation. A tab with no storage opens the home page.
 *
 * Inputs: tripId, pollId.
 * Output: nothing.
 * Examples (checked on the emulator): "Join the trip" on a poll's page → the splash → "I'm in" and a name → the poll
 */
export function rememberPoll(tripId: string, pollId: string): void {
  try {
    window.sessionStorage.setItem(key(tripId), pollId);
  } catch {
    // Storage is blocked: the friend lands on the home page, where the poll is in the Feed.
  }
}

/**
 * Takes the poll to go back to, once: a later visit opens the home page.
 *
 * Inputs: tripId.
 * Output: the poll's id, or null when this visit did not start on a poll.
 * Examples (checked on the emulator): after a join from a poll → its id; the second call → null
 */
export function takePoll(tripId: string): string | null {
  try {
    const pollId = window.sessionStorage.getItem(key(tripId));
    window.sessionStorage.removeItem(key(tripId));
    return pollId;
  } catch {
    return null;
  }
}
