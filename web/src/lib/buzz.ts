/**
 * Gives the phone's short buzz, so a tap is felt as well as seen: a reply
 * circle that changes, a city that opens or closes in Events.
 *
 * Inputs: none.
 * Output: none. A browser without it (an iPhone's) or one that refuses it
 * does nothing, and never blocks the tap.
 * Examples (checked on screen): on an Android phone, tap "Bali" in Events → a 12 ms buzz
 */
export function buzz(): void {
  try {
    navigator.vibrate?.(12);
  } catch {
    /* No haptics here. */
  }
}
