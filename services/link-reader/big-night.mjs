// Says whether a found event is a Big night: an international DJ plays, a
// festival or party that books them, or the Full Moon Party (design/app
// README, exception 54). An international DJ is a known name, so this is a
// list, djs.json, and nothing is looked up.
//
// To add a name, add one line to djs.json, in its place in the order: under
// "djs", an act known beyond one country; under "events", a festival, label
// or party that always books such acts. Run the tests: they check the order.
// Leave out a name that a night could have with nobody playing ("Coming
// Soon", "Special Request"): a longer form of it is safe ("Ultra Singapore",
// not "Ultra").

import { readFileSync } from "node:fs";

const { djs, events } = JSON.parse(readFileSync(new URL("./djs.json", import.meta.url), "utf8"));

const isOneWord = (name) => !name.includes(" ");
const LISTED = [...djs, ...events].map(plainName);
const LONG_NAMES = LISTED.filter((name) => !isOneWord(name));
const ONE_WORD_NAMES = new Set(LISTED.filter(isOneWord));
const ONE_WORD_EVENTS = new Set(events.map(plainName).filter(isOneWord));

/** What stands between the acts and titles in an event's name. */
const BETWEEN = /[,:&+×|/()[\]]|\s[-–—@]\s|\s(?:x|vs\.?|b2b|and|at|with|feat\.?|ft\.?|featuring|pres\.?|presents)\s/i;
/** What may follow an act's name, and says how it plays. */
const HOW_IT_PLAYS = / (?:live|dj|dj set|all night long)$/;

/**
 * Says whether an event's name makes it a Big night. Case, accents and
 * punctuation do not count, and only whole words match.
 *
 * - A listed name of two or more words may stand anywhere in the name.
 * - A listed name of one word must be one whole act, so a word in a title
 *   does not count. "Live", "DJ", "DJ set" or "all night long" may follow it.
 * - A listed event of one word may also start a part of the name, since its
 *   city or its edition often follows ("Dreamstate Sydney").
 * - A tribute is never the act itself.
 *
 * Inputs: name, the event's name as its page writes it.
 * Output: true for a Big night. A name with nothing on the list gives false.
 * Examples (each is a test in big-night.test.mjs):
 *   "HUGEL"; "ÂME DJ"; "CARL COX, NIC FANCIULLI & PROSPA"   → true
 *   "Gordo at Yona Beach Club Phuket"; "OUTWORLD - Klangkuenstler All Night Long" → true
 *   "DJ Shadow Celebrates 30 Years of Endtroducing....."    → true
 *   "Soul of Sydney OPEN AIR feat. Kenny Dope (NYC Hip Hop & House Icon)" → true
 *   "Dreamstate Sydney"; "Full Moon Party"                  → true
 *   "Fisher Street Block Party"; "Sunset Rampage"           → false  (a word in a title, or a part of a word)
 *   "LEVELS: Avicii Tribute Festival"; "Carl Cox Tribute"; "Daft Funk Live at Mustache Bangkok" → false
 *   "LAST LIGHT"; "Half Moon Festival"; ""                  → false
 */
export function isBigNight(name) {
  const words = ` ${plainName(name)} `;
  if (words.includes(" tribute ")) return false;
  if (LONG_NAMES.some((listed) => words.includes(` ${listed} `))) return true;
  return name.split(BETWEEN).map(plainName).some((part) => ONE_WORD_NAMES.has(part.replace(HOW_IT_PLAYS, "")) || ONE_WORD_EVENTS.has(part.split(" ")[0]));
}

/**
 * Writes a name the way two spellings are compared, as the app's wordsOf
 * does (web/src/lib/ids.ts).
 *
 * Inputs: name, any text.
 * Output: its words in lower case, with accents folded and one space
 * between them; "" when it has no letter or digit.
 * Examples (each is a test in big-night.test.mjs):
 *   "BLOND:ISH" → "blond ish"
 *   "Âme"       → "ame"
 */
export function plainName(name) {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join(" ");
}
