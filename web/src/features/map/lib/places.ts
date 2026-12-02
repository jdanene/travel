import type { PlaceKind } from "../../../types/trip";

/**
 * The "What is it?" chips of Add to map that every trip has, in order, with
 * their words. "Other" is not one (owner, 1 Dec 2026: "remove other give
 * the option to create a tag"): a place that is none of these gets a tag
 * the friend makes, and is stored as "other" with that tag.
 */
export const PLACE_KINDS: Array<{ kind: Exclude<PlaceKind, "other">; word: string }> = [
  { kind: "event", word: "Event" },
  { kind: "food", word: "Food" },
  { kind: "beach", word: "Beach" },
  { kind: "activity", word: "Activity" },
];

/** The longest name of a friend's place, as the rules allow. */
export const PLACE_NAME_MAX = 60;

/** The longest tag of a friend's place, as the rules allow (as an event's tag). */
export const PLACE_TAG_MAX = 24;

/**
 * What a place is, in a word, for its card: its tag when it has one, else
 * its kind's word. A place stored as "other" with no tag has none.
 *
 * Inputs: kind — the place's kind; tag — its tag, if any.
 * Output: "Waterfall", "Food", or "" for an untagged "other".
 * Examples (checked on screen): placeWhat("beach") → "Beach"; placeWhat("other", "Waterfall") → "Waterfall"; placeWhat("other") → ""
 */
export function placeWhat(kind: PlaceKind, tag?: string): string {
  return tag?.trim() || PLACE_KINDS.find((entry) => entry.kind === kind)?.word || "";
}

/**
 * Reads a chip's word back into what is stored: one of the trip's own kinds,
 * or "other" with the word as its tag. Case does not count, so a friend who
 * makes "food" picks Food.
 *
 * Inputs: word — a chip's word or a new tag.
 * Output: { kind } or { kind: "other", tag }.
 * Examples (checked on screen): "Food" → { kind: "food" }; "waterfall" → { kind: "other", tag: "waterfall" }
 */
export function kindOfWord(word: string): { kind: PlaceKind; tag?: string } {
  const clean = word.trim().slice(0, PLACE_TAG_MAX);
  const own = PLACE_KINDS.find((entry) => entry.word.toLowerCase() === clean.toLowerCase());
  return own ? { kind: own.kind } : { kind: "other", tag: clean };
}

/** The longest note on a friend's place that the rules accept (database.rules.json, places/custom/$placeId/description). */
export const NOTE_MAX = 200;
