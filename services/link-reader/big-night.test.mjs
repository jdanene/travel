// The header examples of isBigNight and plainName, and a check of djs.json.
// Run: node --test services/link-reader/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isBigNight, plainName } from "./big-night.mjs";

const lists = JSON.parse(readFileSync(new URL("./djs.json", import.meta.url), "utf8"));
const says = (big, ...names) => names.forEach((name) => assert.equal(isBigNight(name), big, name));

test("isBigNight finds an act alone, on a bill or inside a title", () => {
  says(true, "HUGEL", "ÂME DJ", "CARL COX, NIC FANCIULLI & PROSPA", "DJ Shadow Celebrates 30 Years of Endtroducing.....");
  says(true, "Gordo at Yona Beach Club Phuket", "OUTWORLD - Klangkuenstler All Night Long");
  says(true, "Soul of Sydney OPEN AIR feat. Kenny Dope (NYC Hip Hop & House Icon)");
});

test("isBigNight finds a listed event, with its city after it", () => {
  says(true, "Dreamstate Sydney", "Full Moon Party");
});

test("isBigNight takes one word only as a whole act", () => {
  says(false, "Fisher Street Block Party", "Sunset Rampage");
});

test("isBigNight says no to tributes, cover acts and the clubs' own nights", () => {
  says(false, "LEVELS: Avicii Tribute Festival", "Carl Cox Tribute", "Daft Funk Live at Mustache Bangkok", "LAST LIGHT", "Half Moon Festival", "");
});

test("plainName folds case, accents and punctuation", () => {
  assert.equal(plainName("BLOND:ISH"), "blond ish");
  assert.equal(plainName("Âme"), "ame");
});

test("djs.json is two lists in order, with no name twice, empty or of one letter", () => {
  assert.deepEqual(Object.keys(lists), ["djs", "events"]);
  for (const list of Object.values(lists)) {
    const names = list.map(plainName);
    assert.deepEqual(names.filter((name) => name.length < 2), []);
    assert.deepEqual(names, [...names].sort());
  }
  const all = [...lists.djs, ...lists.events].map(plainName);
  assert.deepEqual(all.filter((name, i) => all.indexOf(name) !== i), []);
});
