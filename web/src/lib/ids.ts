/**
 * Makes a database id from a name, so the same name always gives the same
 * id. The trip script uses it for the expected crew, the areas and the
 * venues; the join sheet uses it for a typed name. That is how a typed
 * "Kai" joins as the listed "KAI", and how two phones that pick one name
 * become one member (plan, cases 5 and 6).
 *
 * Kept free of runtime-only TypeScript so that Node runs it as it is from
 * scripts/ (Node strips the types).
 *
 * Inputs: name — any text. Spaces at the ends are ignored.
 * Output: lower-case letters, digits and single hyphens, at most 40
 * characters. Accents fold to their letter. A name with no letter or digit
 * (an emoji alone) gives "u-" and the hex code of its first character,
 * so the id is never empty.
 * Examples:
 *   idFromName("Haad Rin")  → "haad-rin"
 *   idFromName("😀")         → "u-1f600"
 */
export function idFromName(name: string): string {
  const slug = wordsOf(name).join("-").slice(0, 40).replace(/-+$/, "");
  if (slug) return slug;
  const first = name.trim().codePointAt(0) ?? 0;
  return `u-${first.toString(16)}`;
}

/**
 * Splits a name into its words as idFromName spells them, but all of them:
 * the 40-character cut is for ids only.
 *
 * Inputs: name — any text.
 * Output: the words, lower case, with accents folded to their letter; []
 * for a name with no letter or digit.
 * Examples (each is a test in ids.test.ts):
 *   wordsOf("Ben Böhmer (live)") → ["ben", "bohmer", "live"]
 *   wordsOf("😀")                 → []
 */
export function wordsOf(name: string): string[] {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * Makes the database key of an admin email, the same way the rules build
 * it from a signed-in account's email, so the key create-trip writes is the
 * key the rules look up. A key may not hold ".", so each "." becomes ",",
 * a character no email address uses.
 *
 * Inputs: email — an email address, as typed in local/trip.json or as
 * Google reports it.
 * Output: the email in lower case, with every "." replaced by ",".
 * Example:
 *   emailKey("Jo.Owner@Mail.Example.com") → "jo,owner@mail,example,com"
 */
export function emailKey(email: string): string {
  return email.toLowerCase().replaceAll(".", ",");
}

/**
 * Makes a date option's id from its two days, so the same range always
 * gives the same id: two friends who add 13–23 Feb add one option, and the
 * trip script's starting options use the same ids.
 *
 * Inputs: from and to — "YYYY-MM-DD".
 * Output: "from_to".
 * Examples:
 *   dateOptionId("2027-02-13", "2027-02-23") → "2027-02-13_2027-02-23"
 */
export function dateOptionId(from: string, to: string): string {
  return `${from}_${to}`;
}

/**
 * A new id for a friend's place (places/custom): the time and a random
 * tail, so ids sort by when they were added and two at once never collide.
 * Shared by Add to map and Add an event, which both put a place on the map,
 * and by a stay's price history (design exception 72).
 * Inputs: none.
 * Output: an id with letters, digits and "-" only.
 * Examples (checked on the emulator): "m3x8k2a1-7f3k9q"
 */
export function newPlaceId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
