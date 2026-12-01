/**
 * The rules of the events check, against the database emulator: a member
 * adds a show the check found, never over an existing one or one that was
 * removed, a removal's record is set only by the removal and cleared only
 * by a friend's own add, and parties/lastCheck only moves forward. Run with `npm run test:rules`.
 * It uses its own database (project demo-travel-events), so it runs beside
 * rules.test.ts without touching that file's data.
 */
import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { ref, remove, set, update } from "firebase/database";
import { afterAll, beforeAll, describe, it } from "vitest";
import * as paths from "../src/lib/paths";

const T = "t1";
let env: RulesTestEnvironment;

const db = (uid: string) => env.authenticatedContext(uid).database();
const found = { destination: "bali", venue: "Savaya", area: "Uluwatu", date: "2027-02-28", artist: "BEN BÖHMER", link: "https://www.savaya.com/event-calendar/february-28-2027", verified: true, source: "check", at: 1 };
const friends = { ...found, artist: "Boat party", source: "friend", addedBy: "alice" };
type Key = { destination: string; venue: string; date: string; artist: string };
const record = ({ destination, venue, date, artist }: Key) => ({ destination, venue, date, artist });
/** The app's writes: removeShow() and addShow() in features/parties/api/parties.ts. */
const removal = (id: string, show: Key) => ({ [paths.show(T, id)]: null, [paths.showIn(T, id)]: null, [paths.showTags(T, id)]: null, [paths.removedShow(T, id)]: record(show) });
const adding = (id: string, addedBy: string) => ({ [paths.show(T, id)]: { ...friends, addedBy }, [paths.removedShow(T, id)]: null });

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-travel-events",
    database: { rules: readFileSync("../database.rules.json", "utf8"), host: "127.0.0.1", port: Number(process.env.RULES_DB_PORT ?? 9000) },
  });
  await env.withSecurityRulesDisabled((ctx) =>
    set(ref(ctx.database()), {
      trips: { [T]: {
        info: { name: "Bali · Koh Phangan", season: { from: "2027-02-01", to: "2027-03-31" }, destinations: { bali: { name: "Bali" } } },
        crew: { devices: { "uid-a": "alice", "uid-b": "bob", "uid-o": "olga" }, organizers: { "uid-o": true } },
        parties: {
          shows: {
            seed1: { destination: "bali", venue: "Savaya", date: "2027-02-13", artist: "Peggy Gou", verified: true, source: "seed", at: 1 },
            check1: found, weekly1: { ...found, weekly: "mon" }, f1: friends, f2: friends, f3: friends,
          },
          in: { check1: { bob: true }, f1: { bob: true } },
          showTags: { check1: { big: true } },
          removed: { gone1: record(found), gone2: record(found), gone3: record(found) },
        },
      } },
    }),
  );
});

afterAll(() => env.cleanup());

describe("events check rules", () => {
  it("lets a member add a show the check found, confirmed and with an https link", async () => {
    await assertSucceeds(set(ref(db("uid-a"), paths.show(T, "c1")), found));
    await assertFails(set(ref(db("uid-a"), paths.show(T, "c2")), { ...found, verified: false }));
    await assertFails(set(ref(db("uid-a"), paths.show(T, "c3")), { ...found, link: "http://www.savaya.com/" }));
  });

  it("refuses a checked show over a show that exists", async () => {
    await assertFails(set(ref(db("uid-a"), paths.show(T, "seed1")), { ...found, date: "2027-02-13", artist: "PEGGY GOU" }));
  });

  it("records a removal in the same write, by an organizer or the show's adder", async () => {
    await assertSucceeds(update(ref(db("uid-o")), removal("check1", found)));
    await assertSucceeds(update(ref(db("uid-a")), removal("f1", friends)));
    await assertSucceeds(update(ref(db("uid-o")), { ...removal("weekly1", found), [paths.removedShow(T, "weekly1")]: { ...record(found), weekly: "mon" } }));
  });

  it("refuses a record from another friend, with no removal, on an edit, or in another shape", async () => {
    await assertFails(update(ref(db("uid-b")), removal("f2", found)));
    await assertFails(update(ref(db("uid-n")), removal("seed1", found)));
    await assertFails(set(ref(db("uid-a"), paths.removedShow(T, "f2")), record(found)));
    await assertFails(set(ref(db("uid-o"), paths.removedShow(T, "nothing")), record(found)));
    await assertFails(update(ref(db("uid-a")), { [paths.show(T, "f2")]: { ...friends, artist: "Sunset boat" }, [paths.removedShow(T, "f2")]: record(found) }));
    await assertFails(update(ref(db("uid-a")), { ...removal("f2", found), [paths.removedShow(T, "f2")]: true }));
    await assertFails(update(ref(db("uid-a")), { ...removal("f2", found), [paths.removedShow(T, "f2")]: { ...record(found), by: "alice" } }));
    await assertFails(update(ref(db("uid-a")), { ...removal("f2", found), [paths.removedShow(T, "f2")]: { ...record(found), weekly: "monday" } }));
  });

  it("still takes an edit, and a removal from a page that does not write the record yet", async () => {
    await assertSucceeds(set(ref(db("uid-a"), paths.show(T, "f3")), { ...friends, artist: "Sunset boat" }));
    await assertSucceeds(update(ref(db("uid-a")), { [paths.show(T, "f3")]: null, [paths.showIn(T, "f3")]: null, [paths.showTags(T, "f3")]: null }));
  });

  it("refuses the check a removed show, and lets a friend's own add restore it and clear the record", async () => {
    await assertFails(set(ref(db("uid-a"), paths.show(T, "gone1")), found));
    await assertFails(update(ref(db("uid-a")), { [paths.show(T, "gone1")]: found, [paths.removedShow(T, "gone1")]: null }));
    await assertFails(remove(ref(db("uid-a"), paths.removedShow(T, "gone1"))));
    await assertFails(remove(ref(db("uid-o"), paths.removedShow(T, "gone1"))));
    await assertFails(update(ref(db("uid-a")), adding("gone1", "bob")));
    await assertFails(update(ref(db("uid-a")), { ...adding("gone1", "alice"), [paths.removedShow(T, "gone2")]: null }));
    await assertSucceeds(update(ref(db("uid-b")), adding("gone1", "bob")));
    await assertSucceeds(update(ref(db("uid-a")), adding("never-removed", "alice")));
    await assertSucceeds(set(ref(db("uid-a"), paths.show(T, "gone3")), friends));
  });

  it("lets lastCheck move forward only, and only under the writer's member", async () => {
    const now = Date.now();
    await assertSucceeds(set(ref(db("uid-a"), paths.lastCheck(T)), { at: now, by: "alice" }));
    await assertFails(set(ref(db("uid-a"), paths.lastCheck(T)), { at: now - 1000, by: "alice" }));
    await assertFails(set(ref(db("uid-a"), paths.lastCheck(T)), { at: now + 5 * 60_000, by: "alice" }));
    await assertFails(set(ref(db("uid-a"), paths.lastCheck(T)), { at: now + 1000, by: "bob" }));
  });
});
