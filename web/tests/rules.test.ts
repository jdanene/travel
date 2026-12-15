/**
 * The rules tests of Trip 2 (1 to 9), of the admin list (10 to 12, plan
 * D15), of Add dates (13 to 15, plan D16), of Add to map (16 and 17), of
 * weekly shows (18), of the profile photo (19), of a place's photo (20) and
 * of the invite title (21), of organizer keys (22), of trip texts (23 and 24), of the events window (26), of event tags (27), of the Activity list (28 to 36), of an event's picture (37), of an event's times (38) of changing confirmed dates (39), of a stay's room facts (40, design exception 62) and of stay locks (41, design exception 65) and of names (42, design exception 66) and of the itinerary (43, design exception 67) and of the Feed's pictures (44, design exception 68) and of removing a stay (45, design exception 69) and of editing a stay with its price history and marking it unavailable (46 and 47, design exception 72) and of the megaphone guide (48, design exception 74) and of short links (49, design exception 73) and of more than one stay locked in per bucket (50, design exception 75), against the database emulator. Run with
 * `npm run test:rules` in web/; it starts the emulator, runs this file and
 * stops it. Each test names the rule it proves, in the words of plan
 * section 4.
 */
import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { get, ref, remove, set, update } from "firebase/database";
import { afterAll, beforeAll, describe, it } from "vitest";
import { emailKey } from "../src/lib/ids";
import * as paths from "../src/lib/paths";

const T = "t1";
const KEY = "Key0123456789abcdefXYZ";
let env: RulesTestEnvironment;

const db = (uid?: string) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).database();
const ADMIN = "Owner@Example.com";
/** A device signed in with Google: its email, verified or not. */
const google = (uid: string, email: string, verified: boolean) =>
  env.authenticatedContext(uid, { email, email_verified: verified }).database();
const place = (extra: object) => ({ name: "Sunset bar", kind: "food", destination: "bali", lat: -8.64, lng: 115.14, at: 1, ...extra });
const show = (extra: object) => ({ destination: "bali", venue: "Savaya", date: "2027-02-13", artist: "Peggy Gou", verified: true, at: 1, ...extra });

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-travel",
    database: { rules: readFileSync("../database.rules.json", "utf8"), host: "127.0.0.1", port: Number(process.env.RULES_DB_PORT ?? 9000) },
  });
  await env.withSecurityRulesDisabled((ctx) =>
    set(ref(ctx.database()), {
      trips: { [T]: {
        info: { name: "Bali · Koh Phangan", season: { from: "2027-02-01", to: "2027-03-31" }, destinations: { bali: { name: "Bali" } } },
        crew: { devices: { "uid-a": "alice", "uid-b": "bob", "uid-o": "olga", "uid-c": "carl" }, organizers: { "uid-o": true } },
        dates: { options: { o1: { from: "2027-02-13", to: "2027-02-23" } } },
        stay: { options: { s1: { destination: "bali", url: "https://www.airbnb.com/rooms/1", name: "Villa", area: "Uluwatu", addedBy: "bob", at: 1 } } },
        parties: { shows: { seed1: show({ source: "seed" }), f1: show({ source: "friend", addedBy: "alice", artist: "Friend set" }) } },
      } },
      tripSecrets: { [T]: { organizerKey: { [KEY]: true }, admins: { [emailKey(ADMIN)]: true } } },
    }),
  );
});

afterAll(() => env.cleanup());

describe("database rules", () => {
  it("1. refuses a list of /trips", () => assertFails(get(ref(db("uid-a"), "trips"))));

  it("2. lets a signed-in device read one trip, and refuses a device that is not signed in", async () => {
    await assertSucceeds(get(ref(db("uid-a"), paths.trip(T))));
    await assertFails(get(ref(db(), paths.trip(T))));
  });

  it("3. lets a device write its own crew/devices entry and refuses another's", async () => {
    await assertSucceeds(set(ref(db("uid-n"), paths.device(T, "uid-n")), "nina"));
    await assertFails(set(ref(db("uid-n"), paths.device(T, "uid-a")), "nina"));
  });

  it("4. lets a device answer, heart, say in and reply under its member, and refuses under another", async () => {
    const a = db("uid-a");
    await assertSucceeds(set(ref(a, paths.answer(T, "o1", "alice")), "yes"));
    await assertSucceeds(set(ref(a, paths.heart(T, "s1", "alice")), true));
    await assertSucceeds(set(ref(a, paths.inMark(T, "seed1", "alice")), true));
    await assertSucceeds(set(ref(a, paths.member(T, "alice")), { name: "Alice", reply: "in", at: 1 }));
    await assertFails(set(ref(a, paths.answer(T, "o1", "bob")), "yes"));
    await assertFails(set(ref(a, paths.heart(T, "s1", "bob")), true));
    await assertFails(set(ref(a, paths.inMark(T, "seed1", "bob")), true));
    await assertFails(set(ref(a, paths.member(T, "bob")), { name: "Bob", reply: "in", at: 1 }));
  });

  it("5. refuses dates/confirmed and stay/confirmed to a device that is not an organizer", async () => {
    await assertFails(set(ref(db("uid-a"), paths.datesConfirmed(T)), { optionId: "o1", by: "alice", at: 1 }));
    await assertFails(set(ref(db("uid-a"), paths.stayConfirmed(T, "bali")), { stayId: "s1", by: "alice", at: 1 }));
  });

  it("6. makes a device an organizer with a real key, and refuses a wrong key", async () => {
    const b = db("uid-b");
    await assertFails(set(ref(b, paths.organizerClaim(T, "uid-b")), "WrongKey0123456789abc"));
    await assertFails(set(ref(b, paths.organizer(T, "uid-b")), true));
    await assertSucceeds(set(ref(b, paths.organizerClaim(T, "uid-b")), KEY));
    await assertSucceeds(set(ref(b, paths.organizer(T, "uid-b")), true));
  });

  it("7. refuses any read of /tripSecrets", async () => {
    await assertFails(get(ref(db("uid-o"), `tripSecrets/${T}`)));
    await assertFails(get(ref(db("uid-b"), paths.organizerClaim(T, "uid-b"))));
  });

  it("8. refuses an answer of \"perhaps\", a name of 200 characters and an unknown destination", async () => {
    const a = db("uid-a");
    await assertFails(set(ref(a, paths.answer(T, "o1", "alice")), "perhaps"));
    await assertFails(set(ref(a, paths.member(T, "alice")), { name: "x".repeat(200), reply: "in", at: 1 }));
    await assertFails(set(ref(a, paths.stayOption(T, "s2")),
      { destination: "mars", url: "https://www.airbnb.com/rooms/2", name: "Villa", area: "Uluwatu", addedBy: "alice", at: 1 }));
  });

  it("9. lets only the member who added a show, or an organizer, edit or remove it", async () => {
    await assertFails(update(ref(db("uid-c"), paths.show(T, "f1")), { artist: "Carl's edit" }));
    await assertSucceeds(update(ref(db("uid-a"), paths.show(T, "f1")), { artist: "Alice's edit" }));
    await assertFails(remove(ref(db("uid-a"), paths.show(T, "seed1"))));
    await assertSucceeds(update(ref(db("uid-a"), "/"), { [paths.show(T, "f1")]: null, [paths.showIn(T, "f1")]: null }));
    await assertSucceeds(remove(ref(db("uid-o"), paths.show(T, "seed1"))));
  });

  it("10. makes a device an organizer when its verified email is on the admin list", () =>
    assertSucceeds(set(ref(google("uid-g1", "owner@example.com", true), paths.organizer(T, "uid-g1")), true)));

  it("11. refuses the organizer mark to an admin email that is not verified", () =>
    assertFails(set(ref(google("uid-g2", "owner@example.com", false), paths.organizer(T, "uid-g2")), true)));

  it("12. refuses the organizer mark to a verified email that is not on the admin list", () =>
    assertFails(set(ref(google("uid-g3", "friend@example.com", true), paths.organizer(T, "uid-g3")), true)));

  it("13. lets a friend add a date option with its Yes in one write, under its own member", async () => {
    const id = "2027-02-18_2027-02-24";
    await assertSucceeds(update(ref(db("uid-a"), "/"), {
      [paths.dateOption(T, id)]: { from: "2027-02-18", to: "2027-02-24", addedBy: "alice", at: 1 },
      [paths.answer(T, id, "alice")]: "yes",
    }));
    await assertFails(set(ref(db("uid-a"), paths.dateOption(T, "2027-02-19_2027-02-25")), { from: "2027-02-19", to: "2027-02-25", addedBy: "bob", at: 1 }));
  });

  it("14. refuses an option over one that exists, and lets the adder remove it with its answers", async () => {
    const id = "2027-03-01_2027-03-05";
    await assertSucceeds(set(ref(db("uid-b"), paths.dateOption(T, id)), { from: "2027-03-01", to: "2027-03-05", addedBy: "bob", at: 1 }));
    await assertFails(set(ref(db("uid-a"), paths.dateOption(T, id)), { from: "2027-03-01", to: "2027-03-05", addedBy: "alice", at: 2 }));
    await assertFails(remove(ref(db("uid-a"), paths.dateOption(T, id))));
    await assertSucceeds(update(ref(db("uid-b"), "/"), { [paths.dateOption(T, id)]: null, [paths.optionAnswers(T, id)]: null }));
  });

  it("15. refuses an option with To before From", async () => {
    const a = db("uid-a");
    await assertFails(set(ref(a, paths.dateOption(T, "2027-02-20_2027-02-10")), { from: "2027-02-20", to: "2027-02-10", addedBy: "alice", at: 1 }));
  });

  it("16. lets a member put a place on the map under its member, and refuses it under another", async () => {
    await assertSucceeds(set(ref(db("uid-a"), paths.customPlace(T, "p1")), place({ addedBy: "alice" })));
    await assertFails(set(ref(db("uid-a"), paths.customPlace(T, "p2")), place({ addedBy: "bob" })));
  });

  it("17. takes a place anywhere in the world, and refuses a position off the globe", async () => {
    await assertSucceeds(set(ref(db("uid-a"), paths.customPlace(T, "p3")), place({ addedBy: "alice", lat: 40.71, lng: -74.0 })));
    await assertFails(set(ref(db("uid-a"), paths.customPlace(T, "p4")), place({ addedBy: "alice", lat: 95, lng: 100.0 })));
  });

  it("18. takes a weekly show's day as a day name and refuses anything else", async () => {
    const a = db("uid-a");
    await assertSucceeds(set(ref(a, paths.show(T, "w1")), show({ source: "friend", addedBy: "alice", artist: "Sunday Session", date: "2027-02-07", weekly: "sun" })));
    await assertFails(set(ref(a, paths.show(T, "w2")), show({ source: "friend", addedBy: "alice", artist: "Funday", date: "2027-02-07", weekly: "sunday" })));
  });

  it("19. keeps a member's photo, and refuses one that is too long or not a JPEG data URL", async () => {
    const a = db("uid-a");
    await set(ref(a, paths.member(T, "alice")), { name: "Alice", reply: "in", at: 1 });
    await assertSucceeds(set(ref(a, paths.memberField(T, "alice", "photo")), "data:image/jpeg;base64,/9j/4AAQ"));
    await assertFails(set(ref(a, paths.memberField(T, "alice", "photo")), "data:image/jpeg;base64," + "A".repeat(30000)));
    await assertFails(set(ref(a, paths.memberField(T, "alice", "photo")), "data:image/png;base64,iVBOR"));
  });

  it("20. keeps a place's photo and description, and refuses a photo over 80 000 characters", async () => {
    const a = db("uid-a");
    await assertSucceeds(set(ref(a, paths.customPlace(T, "ph1")), place({ addedBy: "alice", description: "Sunset drinks", photo: "data:image/jpeg;base64,/9j/4AAQ" })));
    await assertFails(set(ref(a, paths.customPlace(T, "ph2")), place({ addedBy: "alice", photo: "data:image/jpeg;base64," + "A".repeat(80000) })));
    // The note alone may change, by the friend who added the place and nobody else's device (owner, 1 Dec 2026).
    await assertSucceeds(set(ref(a, `${paths.customPlace(T, "ph1")}/description`), "Must arrive 7am-7pm on Tuesday"));
    await assertFails(set(ref(db("uid-c"), `${paths.customPlace(T, "ph1")}/description`), "Not mine"));
    // A place may carry a tag the friend made, of 1 to 24 characters.
    await assertSucceeds(set(ref(a, paths.customPlace(T, "tg1")), place({ addedBy: "alice", kind: "other", tag: "Waterfall" })));
    await assertFails(set(ref(a, paths.customPlace(T, "tg2")), place({ addedBy: "alice", kind: "other", tag: "x".repeat(25) })));
  });

  it("21. lets only an organizer write the invite title, of 1 to 60 characters", async () => {
    await assertFails(set(ref(db("uid-a"), paths.inviteTitle(T)), "Alice's trip"));
    await assertSucceeds(set(ref(db("uid-o"), paths.inviteTitle(T)), "Bali & Koh Phangan 2027"));
    await assertFails(set(ref(db("uid-o"), paths.inviteTitle(T)), "x".repeat(61)));
  });

  it("22. lets an organizer add an organizer key, never a friend, and never over one", async () => {
    await assertFails(set(ref(db("uid-a"), paths.organizerKey(T, "FriendKey0123456789abcde")), true));
    await assertSucceeds(set(ref(db("uid-o"), paths.organizerKey(T, "CoOrgKey0123456789abcdef")), true));
    await assertFails(set(ref(db("uid-o"), paths.organizerKey(T, KEY)), null));
  });

  // Fictional numbers only: the repo is public.
  const number = (e164: string) => ({ e164, at: 1 });

  it("23. lets a member write, read and remove only its own phone, in E.164", async () => {
    const a = db("uid-a");
    await assertSucceeds(set(ref(a, paths.phone(T, "alice")), number("+14155550101")));
    await assertSucceeds(get(ref(a, paths.phone(T, "alice"))));
    await assertFails(set(ref(a, paths.phone(T, "bob")), number("+14155550102")));
    await assertFails(set(ref(a, paths.phone(T, "alice")), number("415-555-0101")));
    await assertSucceeds(remove(ref(a, paths.phone(T, "alice"))));
  });

  it("24. lets a member or an organizer read every phone, and a device that has not joined read none", async () => {
    await set(ref(db("uid-b"), paths.phone(T, "bob")), number("+14155550102"));
    await assertSucceeds(get(ref(db("uid-a"), paths.phones(T))));
    await assertSucceeds(get(ref(db("uid-o"), paths.phones(T))));
    await assertFails(get(ref(db("uid-x"), paths.phones(T))));
  });



  it("27. lets any member tag an event and name a new tag, with a short slug and name, and refuses a device that has not joined", async () => {
    // Any day is a show's day (owner, 24 Nov 2026: "no restrictions"); this one is in January.
    await assertSucceeds(set(ref(db("uid-a"), paths.show(T, "j1")), show({ source: "friend", addedBy: "alice", date: "2027-01-10" })));
    const x = db("uid-x");
    await assertFails(set(ref(x, paths.showTag(T, "j1", "big")), true));
    await assertFails(set(ref(x, paths.tagName(T, "x")), "X"));
    const a = db("uid-a");
    await assertSucceeds(update(ref(a), { [paths.showTag(T, "j1", "rooftop")]: true, [paths.tagName(T, "rooftop")]: "Rooftop" }));
    await assertSucceeds(remove(ref(db("uid-b"), paths.showTag(T, "j1", "rooftop"))));
    await assertFails(set(ref(a, paths.tagName(T, "rooftop")), "Roof"));
    await assertFails(set(ref(a, paths.showTag(T, "j1", "Not A Slug")), true));
    await assertFails(set(ref(a, paths.showTag(T, "j1", "big")), false));
    await assertFails(set(ref(a, paths.showTag(T, "nope", "big")), true));
    await assertFails(set(ref(a, paths.tagName(T, "long")), "x".repeat(25)));
  });
  it("28. lets a member post as itself, and refuses a post as another member or with no text", async () => {
    const a = db("uid-a");
    await assertSucceeds(set(ref(a, paths.activityEntry(T, "p1")), { kind: "post", by: "alice", at: 1, text: "Anyone flying from London?" }));
    await assertFails(set(ref(a, paths.activityEntry(T, "p2")), { kind: "post", by: "bob", at: 1, text: "Hi" }));
    await assertFails(set(ref(a, paths.activityEntry(T, "p3")), { kind: "post", by: "alice", at: 1 }));
    await assertFails(set(ref(a, paths.activityEntry(T, "p4")), { kind: "post", by: "alice", at: 1, text: "x".repeat(1001) }));
    const styled = (length: number) => ({ kind: "poll", by: "alice", at: 1, text: "x".repeat(length), options: ["Villa", "Hotel"] });
    await assertSucceeds(set(ref(a, paths.activityEntry(T, "p6")), styled(2000)));
    await assertFails(set(ref(a, paths.activityEntry(T, "p7")), styled(2001)));
    await assertFails(set(ref(db("uid-x"), paths.activityEntry(T, "p5")), { kind: "event-found", at: 1, text: "Zamna" }));
    await assertSucceeds(set(ref(a, paths.activityEntry(T, "f1")), { kind: "event-found", at: 1, text: "Zamna at Phuket, 29 Jan" }));
  });

  it("29. refuses an edit to a message, even by its author, and a poll with one option or a long one", async () => {
    const a = db("uid-a");
    await assertFails(set(ref(a, paths.activityEntry(T, "p1")), { kind: "post", by: "alice", at: 2, text: "Edited" }));
    await assertFails(set(ref(a, `${paths.activityEntry(T, "p1")}/text`), "Edited"));
    await assertFails(set(ref(a, paths.activityEntry(T, "q2")), { kind: "poll", by: "alice", at: 1, text: "Villa?", options: ["Yes"] }));
    await assertFails(set(ref(a, paths.activityEntry(T, "q3")), { kind: "poll", by: "alice", at: 1, text: "Villa?", options: ["Yes", "x".repeat(101)] }));
    await assertSucceeds(set(ref(a, paths.activityEntry(T, "q1")), { kind: "poll", by: "alice", at: 1, text: "Villa or hotel?", options: ["Villa", "Hotel"] }));
  });

  it("29b. lets any member change a poll's words as itself, one revision at a time, and refuses a visitor, a stale save, or a change to who asked, when or how many options", async () => {
    // The organizer's poll, edited before editors and revisions were stored.
    const entry = paths.activityEntry(T, "q4");
    await env.withSecurityRulesDisabled((ctx) => set(ref(ctx.database(), entry), { kind: "poll", by: "olga", at: 1, text: "Villa?", options: ["Villa", "Hotel"], edited: 2 }));
    const edit = (editor: string, rev: number | null, extra: object = {}) => ({
      [paths.pollField(T, "q4", "text")]: "Villa or a hotel?",
      [paths.pollField(T, "q4", "options")]: ["A villa", "Hotel"],
      [paths.pollField(T, "q4", "edited")]: 5,
      [paths.pollField(T, "q4", "editedBy")]: editor,
      [paths.pollField(T, "q4", "rev")]: rev,
      ...extra,
    });
    await assertFails(update(ref(db("uid-x")), edit("xena", 1)));
    await assertFails(update(ref(db("uid-b")), edit("carl", 1)));
    await assertFails(update(ref(db("uid-b")), edit("bob", 1, { [`${entry}/by`]: "bob" })));
    await assertFails(update(ref(db("uid-b")), edit("bob", 1, { [`${entry}/at`]: 9 })));
    await assertFails(update(ref(db("uid-b")), edit("bob", 1, { [paths.pollField(T, "q4", "options")]: ["A", "B", "C"] })));
    await assertFails(update(ref(db("uid-b")), edit("bob", null)));
    await assertFails(update(ref(db("uid-b")), edit("bob", 2)));
    await assertFails(set(ref(db("uid-a"), paths.pollField(T, "p1", "edited")), 5));
    await assertSucceeds(update(ref(db("uid-b")), edit("bob", 1)));
    await assertFails(update(ref(db("uid-c")), edit("carl", 1)));
    await assertSucceeds(update(ref(db("uid-c")), edit("carl", 2)));
  });

  it("30. lets a member vote and reply under its own member, change its vote, and refuses under another", async () => {
    const b = db("uid-b");
    await assertSucceeds(set(ref(b, paths.activityVote(T, "q1", "bob")), 0));
    await assertSucceeds(set(ref(b, paths.activityVote(T, "q1", "bob")), 1));
    await assertFails(set(ref(b, paths.activityVote(T, "q1", "alice")), 0));
    await assertFails(set(ref(b, paths.activityVote(T, "q1", "bob")), 2));
    await assertSucceeds(set(ref(b, paths.activityReply(T, "p1", "r1")), { by: "bob", at: 1, text: "Me!" }));
    await assertFails(set(ref(b, paths.activityReply(T, "p1", "r2")), { by: "alice", at: 1, text: "Me!" }));
  });

  it("31. lets the author delete its post with its replies and votes, and refuses another friend", async () => {
    await assertFails(update(ref(db("uid-c")), { [paths.activityEntry(T, "p1")]: null, [paths.activityReplies(T, "p1")]: null }));
    await assertSucceeds(update(ref(db("uid-a")), { [paths.activityEntry(T, "p1")]: null, [paths.activityReplies(T, "p1")]: null }));
    await assertSucceeds(update(ref(db("uid-o")), { [paths.activityEntry(T, "q1")]: null, [paths.activityVotes(T, "q1")]: null }));
    await assertFails(remove(ref(db("uid-a"), paths.activityEntry(T, "f1"))));
  });

  it("32. takes a GIF post from KLIPY's host only, and several emoji per member under its own id", async () => {
    const a = db("uid-a");
    const b = db("uid-b");
    const gif = "https://static.klipy.com/ii/935d7ab9d8c6202580a668421940ec81/14/af/JUY.webp";
    await assertSucceeds(set(ref(a, paths.activityEntry(T, "g1")), { kind: "post", by: "alice", at: 1, gif, gifW: 498, gifH: 498 }));
    await assertFails(set(ref(a, paths.activityEntry(T, "g2")), { kind: "post", by: "alice", at: 1, gif: "https://evil.example/x.gif" }));
    await assertSucceeds(set(ref(b, paths.activityReaction(T, "g1", "bob", "1f525")), 1));
    await assertSucceeds(set(ref(b, paths.activityReaction(T, "g1", "bob", "7tv-01FCY771D800007PQ2DF3GDTN6-RainTime")), 2));
    await assertFails(set(ref(b, paths.activityReaction(T, "g1", "alice", "1f525")), 1));
    await assertFails(set(ref(b, paths.activityReaction(T, "g1", "bob", "Not-a-key")), 1));
    await assertFails(set(ref(b, paths.activityReaction(T, "nope", "bob", "1f525")), 1));
    await assertSucceeds(update(ref(a), { [paths.activityEntry(T, "g1")]: null, [paths.activityReactions(T, "g1")]: null }));
  });

  it("33. lets a member take its own automatic line off the Feed, with its emoji, and refuses another friend", async () => {
    const a = db("uid-a");
    await assertSucceeds(set(ref(a, paths.activityEntry(T, "in1")), { kind: "event-in", by: "alice", at: 1, text: "Peggy Gou at Savaya", ref: "show1" }));
    await assertFails(update(ref(db("uid-c")), { [paths.activityEntry(T, "in1")]: null, [paths.activityReactions(T, "in1")]: null }));
    await assertSucceeds(update(ref(a), { [paths.activityEntry(T, "in1")]: null, [paths.activityReactions(T, "in1")]: null }));
  });
  it("34. lets a member reply under an automatic line, and its author take the line off with the replies", async () => {
    const a = db("uid-a");
    await assertSucceeds(set(ref(a, paths.activityEntry(T, "in2")), { kind: "event-in", by: "alice", at: 1, text: "Peggy Gou at Savaya", ref: "show1" }));
    await assertSucceeds(set(ref(db("uid-b"), paths.activityReply(T, "in2", "r1")), { by: "bob", at: 2, text: "Same!" }));
    await assertFails(set(ref(a, paths.activityReply(T, "gone", "r1")), { by: "alice", at: 2, text: "Hi" }));
    await assertSucceeds(update(ref(a), { [paths.activityEntry(T, "in2")]: null, [paths.activityReactions(T, "in2")]: null, [paths.activityReplies(T, "in2")]: null }));
  });

  it("35. takes a GIF reply from KLIPY's host with no words, and refuses one from another host", async () => {
    const b = db("uid-b");
    await assertSucceeds(set(ref(db("uid-a"), paths.activityEntry(T, "g3")), { kind: "post", by: "alice", at: 1, text: "Who's in?" }));
    await assertSucceeds(set(ref(b, paths.activityReply(T, "g3", "r1")), { by: "bob", at: 2, gif: "https://static.klipy.com/ii/a1/b2/c3.webp", gifW: 220, gifH: 220 }));
    await assertFails(set(ref(b, paths.activityReply(T, "g3", "r2")), { by: "bob", at: 2, gif: "https://evil.example/x.gif" }));
  });

  it("36. lets a reply's author delete it, refuses another friend, and never an edit", async () => {
    const a = db("uid-a");
    const b = db("uid-b");
    await assertSucceeds(set(ref(a, paths.activityEntry(T, "d1")), { kind: "post", by: "alice", at: 1, text: "Flights?" }));
    await assertSucceeds(set(ref(b, paths.activityReply(T, "d1", "r1")), { by: "bob", at: 2, text: "Booked" }));
    await assertFails(set(ref(a, paths.activityReply(T, "d1", "r1")), null));
    await assertFails(set(ref(b, paths.activityReply(T, "d1", "r1")), { by: "bob", at: 3, text: "Edited" }));
    await assertSucceeds(set(ref(b, paths.activityReply(T, "d1", "r1")), null));
  });

  it("37. keeps an event's https picture on a friend's own edit, and refuses one that is not https", async () => {
    const a = db("uid-a");
    await assertSucceeds(set(ref(a, paths.show(T, "p1")), show({ source: "friend", addedBy: "alice", artist: "Picture night", photoUrl: "https://example.com/flyer.jpg" })));
    await assertFails(set(ref(a, paths.show(T, "p1")), show({ source: "friend", addedBy: "alice", artist: "Picture night", photoUrl: "http://example.com/flyer.jpg" })));
  });

  it("38. keeps a friend's own event's start and end as HH:MM, and refuses an end without a start", async () => {
    const a = db("uid-a");
    await assertSucceeds(set(ref(a, paths.show(T, "p2")), show({ source: "friend", addedBy: "alice", artist: "Late night", startTime: "22:00", endTime: "04:00" })));
    await assertSucceeds(update(ref(a, paths.show(T, "p2")), { startTime: "22:30" }));
    await assertFails(set(ref(a, paths.show(T, "p2")), show({ source: "friend", addedBy: "alice", artist: "Late night", endTime: "04:00" })));
    await assertFails(update(ref(a, paths.show(T, "p2")), { startTime: "10 pm" }));
  });

  it("39. lets an organizer put other dates in place of the standing confirm only by naming it, never a friend", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      update(ref(ctx.database(), `trips/${T}/dates`), { "options/o2": { from: "2027-02-18", to: "2027-02-24" }, confirmed: { optionId: "o1", by: "olga", at: 5 } }),
    );
    const o = db("uid-o");
    await assertFails(set(ref(db("uid-a"), paths.datesConfirmed(T)), { optionId: "o2", by: "alice", at: 6, replaces: 5 }));
    await assertFails(set(ref(o, paths.datesConfirmed(T)), { optionId: "o2", by: "olga", at: 6 }));
    await assertSucceeds(set(ref(o, paths.datesConfirmed(T)), { optionId: "o2", by: "olga", at: 6, replaces: 5 }));
    // A second organizer who still saw the confirm of at 5 loses to the one made meanwhile.
    await assertFails(set(ref(o, paths.datesConfirmed(T)), { optionId: "o1", by: "olga", at: 7, replaces: 5 }));
    await assertSucceeds(set(ref(o, paths.datesConfirmed(T)), null));
  });

  it("40. keeps a stay's guests, price, rooms, rating and up to six a0.muscache.com photos, and refuses a seventh photo, another host or a price that is not whole dollars (exception 62)", async () => {
    const a = db("uid-a");
    const room = { destination: "bali", url: "https://www.airbnb.com/rooms/1644721404154005153", name: "Villa", area: "Kuta", addedBy: "alice", at: 1 };
    const photo = (n: number) => `https://a0.muscache.com/im/pictures/hosting/Hosting-1644721404154005153/original/${n}.jpeg?im_w=720`;
    await assertSucceeds(set(ref(a, paths.stayOption(T, "r1")),
      { ...room, guests: 5, price: 2140, bedrooms: 4, beds: 4, baths: 1.5, rating: 4.88, reviewCount: 26, photoUrl: photo(0), photos: [0, 1, 2, 3, 4, 5].map(photo) }));
    await assertSucceeds(set(ref(a, paths.stayOption(T, "r2")), { ...room, isNew: true }));
    await assertFails(set(ref(a, paths.stayOption(T, "r3")), { ...room, photos: [0, 1, 2, 3, 4, 5, 6].map(photo) }));
    await assertFails(set(ref(a, paths.stayOption(T, "r3")), { ...room, photos: ["https://evil.example/a0.muscache.com/1.jpeg"] }));
    await assertFails(set(ref(a, paths.stayOption(T, "r3")), { ...room, rating: 5.1 }));
    await assertFails(set(ref(a, paths.stayOption(T, "r3")), { ...room, guests: 2.5 }));
    await assertFails(set(ref(a, paths.stayOption(T, "r3")), { ...room, baths: 1.25 }));
    await assertFails(set(ref(a, paths.stayOption(T, "r3")), { ...room, isNew: false }));
    for (const price of [2140.5, 0, "2140"]) await assertFails(set(ref(a, paths.stayOption(T, "r3")), { ...room, price }));
  });

  it("41. lets an organizer lock in a stay with lockRev one higher, refuses a second lock made on the same lockRev, a friend's lock and a lock on a missing stay, and only removes an older confirm (exception 65)", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      update(ref(ctx.database(), paths.trip(T)), {
        "crew/devices/uid-p": "pat",
        "crew/organizers/uid-p": true,
        "stay/options/s2": { destination: "bali", url: "https://www.airbnb.com/rooms/2", name: "Villa 2", area: "Uluwatu", addedBy: "bob", at: 2 },
        "stay/confirmed/bali": { stayId: "s1", by: "olga", at: 1 },
      }),
    );
    const o = db("uid-o");
    const p = db("uid-p");
    const lock = (stayId: string, rev: number, more: object = {}) => ({ [paths.stayLock(T, stayId)]: { by: "olga", at: 3 }, [paths.stayLockRev(T)]: rev, ...more });
    await assertFails(set(ref(o, paths.stayLock(T, "s2")), { by: "olga", at: 3 }));
    await assertFails(update(ref(db("uid-a")), lock("s2", 1)));
    await assertFails(update(ref(o), lock("missing", 1)));
    // The first organizer locks s2 and clears the older confirm in the same write.
    await assertSucceeds(update(ref(o), lock("s2", 1, { [paths.stayConfirmed(T, "bali")]: null })));
    // The second still saw lockRev empty: refused. On the new lockRev the lock moves.
    await assertFails(update(ref(p), lock("s1", 1, { [paths.stayLock(T, "s2")]: null })));
    await assertSucceeds(update(ref(p), lock("s1", 2, { [paths.stayLock(T, "s2")]: null })));
    // An older confirm is never written again.
    await assertFails(update(ref(o), { [paths.stayConfirmed(T, "bali")]: { stayId: "s1", by: "olga", at: 4 }, [paths.stayLockRev(T)]: 3 }));
  });

  it("42. lets a member rename itself and an organizer rename a member, only its name, never another friend, a missing member or 25 characters (exception 66)", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      update(ref(ctx.database(), paths.trip(T)), {
        "crew/members/rb": { name: "RB", reply: "in", at: 1 },
        "crew/devices/uid-rb": "rb",
      }),
    );
    const name = (memberId: string) => paths.memberField(T, memberId, "name");
    await assertSucceeds(set(ref(db("uid-rb"), name("rb")), "Robert"));
    await assertFails(set(ref(db("uid-a"), name("rb")), "Bobby"));
    await assertSucceeds(set(ref(db("uid-o"), name("rb")), "Rob"));
    await assertFails(set(ref(db("uid-o"), paths.memberField(T, "rb", "reply")), "out"));
    await assertFails(set(ref(db("uid-o"), paths.memberField(T, "rb", "photo")), "data:image/jpeg;base64,AAAA"));
    await assertFails(set(ref(db("uid-o"), name("nobody")), "Ghost"));
    await assertFails(set(ref(db("uid-o"), name("rb")), "R".repeat(25)));
  });

  it("43. lets only an organizer write the itinerary, under its own member, of 1 to 2000 characters, and nothing else in it (exception 67)", async () => {
    const at = paths.itinerary(T);
    await assertSucceeds(set(ref(db("uid-o"), at), { text: "🌴 <b>Bali</b>", by: "olga", at: 1 }));
    await assertFails(set(ref(db("uid-a"), at), { text: "🌴 Bali", by: "alice", at: 2 }));
    await assertFails(set(ref(db("uid-o"), at), { text: "🌴 Bali", by: "alice", at: 3 }));
    await assertFails(set(ref(db("uid-o"), at), { text: "", by: "olga", at: 4 }));
    await assertFails(set(ref(db("uid-o"), at), { text: "x".repeat(2001), by: "olga", at: 5 }));
    await assertFails(set(ref(db("uid-o"), at), { text: "🌴 Bali", by: "olga", at: 6, extra: true }));
    await assertSucceeds(set(ref(db("uid-o"), at), null));
  });

  it("44. lets a member post pictures with its line in one write, under its own member, never over one or past the size, and the poster or an organizer delete them, even when one is already gone (exception 68)", async () => {
    const a = db("uid-a");
    const jpeg = (chars: number) => "data:image/jpeg;base64," + "A".repeat(chars - 23);
    const line = (id: string, media: object[]) => ({ [paths.activityEntry(T, id)]: { kind: "post", by: "alice", at: 1, media } });
    await assertSucceeds(update(ref(a), { ...line("m1", [{ id: "pic1", w: 1280, h: 960 }]), [paths.mediaItem(T, "pic1")]: { by: "alice", at: 1, data: jpeg(1000) } }));
    await assertSucceeds(update(ref(a), { [paths.activityEntry(T, "m4")]: { kind: "poll", by: "alice", at: 1, text: "Which villa?", options: ["This", "That"], media: [{ id: "pic6", w: 10, h: 10 }] }, [paths.mediaItem(T, "pic6")]: { by: "alice", at: 1, data: jpeg(100) } }));
    await assertSucceeds(get(ref(db("uid-c"), paths.mediaItem(T, "pic1"))));
    await assertFails(get(ref(db(), paths.mediaItem(T, "pic1"))));
    await assertFails(get(ref(db("uid-c"), "media")));
    // A line naming a picture that is not saved with it, a picture over another, under another member, or too large.
    await assertFails(update(ref(a), line("m2", [{ id: "nowhere", w: 10, h: 10 }])));
    await assertFails(set(ref(db("uid-c"), paths.mediaItem(T, "pic1")), { by: "carl", at: 2, data: jpeg(1000) }));
    await assertFails(set(ref(a, paths.mediaItem(T, "pic2")), { by: "bob", at: 1, data: jpeg(1000) }));
    await assertFails(set(ref(a, paths.mediaItem(T, "pic3")), { by: "alice", at: 1, data: jpeg(450001) }));
    await assertFails(set(ref(a, paths.mediaItem(T, "pic4")), { by: "alice", at: 1, data: "data:image/png;base64,AAAA" }));
    await assertSucceeds(set(ref(a, paths.mediaItem(T, "gif1")), { by: "alice", at: 1, data: "data:image/gif;base64,R0lGODlh" }));
    // Another friend cannot delete them; the poster can, and an organizer can, with the line.
    await assertFails(set(ref(db("uid-c"), paths.mediaItem(T, "gif1")), null));
    await assertSucceeds(set(ref(a, paths.mediaItem(T, "gif1")), null));
    await assertSucceeds(update(ref(db("uid-o")), { [paths.activityEntry(T, "m1")]: null, [paths.mediaItem(T, "pic1")]: null }));
    // A line whose picture is already gone can still be deleted with it.
    await assertSucceeds(update(ref(a), { ...line("m3", [{ id: "pic5", w: 10, h: 10 }]), [paths.mediaItem(T, "pic5")]: { by: "alice", at: 1, data: jpeg(100) } }));
    await env.withSecurityRulesDisabled((ctx) => set(ref(ctx.database(), paths.mediaItem(T, "pic5")), null));
    await assertSucceeds(update(ref(a), { [paths.activityEntry(T, "m3")]: null, [paths.mediaItem(T, "pic5")]: null }));
  });
  it("45. lets a stay's adder or an organizer remove it with its hearts in one write, never another friend, hearts alone, or a stay locked in by a lock or an older confirm (exception 69)", async () => {
    const villa = (name: string, more: object = {}) => ({ url: `https://www.airbnb.com/rooms/${name}`, name, area: "Uluwatu", addedBy: "bob", at: 5, ...more });
    await env.withSecurityRulesDisabled((ctx) =>
      update(ref(ctx.database(), paths.trip(T)), {
        "stay/options/r10": villa("r10", { destination: "bali" }),
        "stay/hearts/r10": { alice: true, bob: true },
        "stay/options/r11": villa("r11"),
        "stay/options/r12": villa("r12"),
        "stay/locks/r12": { by: "olga", at: 5 },
        "stay/options/r13": villa("r13", { destination: "bali" }),
        "stay/confirmed/bali": { stayId: "r13", by: "olga", at: 5 },
      }),
    );
    const removal = (id: string) => ({ [paths.stayOption(T, id)]: null, [paths.stayHearts(T, id)]: null });
    const b = db("uid-b");
    await assertFails(update(ref(db("uid-c")), removal("r10")));
    await assertFails(update(ref(b), { [paths.stayHearts(T, "r10")]: null }));
    await assertSucceeds(update(ref(b), removal("r10")));
    const left = await get(ref(db("uid-a"), `${paths.trip(T)}/stay`));
    if (left.child("options/r10").exists() || left.child("hearts/r10").exists()) throw new Error("r10 or its hearts are still there");
    // The same listing can be added again once it is gone.
    await assertSucceeds(set(ref(b, paths.stayOption(T, "r10")), villa("r10", { destination: "bali" })));
    await assertSucceeds(update(ref(db("uid-o")), removal("r11")));
    await assertFails(update(ref(db("uid-o")), removal("r12")));
    await assertFails(update(ref(b), removal("r12")));
    await assertFails(update(ref(db("uid-o")), removal("r13")));
  });

  it("46. lets a stay's adder or an organizer edit it field by field, the price with the price it replaces, never another friend, the link, a locked stay's nights, or a history entry without its price change (exception 72)", async () => {
    const at = (id: string, field: string) => `${paths.stayOption(T, id)}/${field}`;
    await env.withSecurityRulesDisabled((ctx) =>
      update(ref(ctx.database(), paths.trip(T)), {
        "stay/options/e1": { url: "https://www.airbnb.com/rooms/e1", name: "E1", area: "Uluwatu", addedBy: "bob", at: 5, price: 3429 },
        "stay/options/e2": { url: "https://www.airbnb.com/rooms/e2", name: "E2", area: "Uluwatu", addedBy: "bob", at: 5, from: "2027-02-15", to: "2027-02-22" },
        "stay/locks/e2": { by: "olga", at: 5 },
      }),
    );
    const b = db("uid-b");
    const priceTo = (price: number, was: object, by = "bob") => ({ [at("e1", "price")]: price, [at("e1", "priceWas/k1")]: { ...was, by, at: 6 } });
    await assertSucceeds(update(ref(b), { [at("e1", "name")]: "E1 new", [at("e1", "from")]: "2027-02-16", [at("e1", "to")]: "2027-02-20", [at("e1", "guests")]: 4 }));
    await assertSucceeds(update(ref(db("uid-o")), { [at("e1", "area")]: "Kuta", [at("e1", "city")]: "Bali", [at("e1", "destination")]: "bali" }));
    await assertFails(update(ref(db("uid-a")), { [at("e1", "name")]: "Mine" }));
    await assertFails(update(ref(b), { [at("e1", "url")]: "https://www.airbnb.com/rooms/e9" }));
    await assertFails(update(ref(b), { [at("e1", "to")]: "2027-02-10" }));
    // A history entry names the price it replaces, comes with a new price, and is the writer's own.
    await assertFails(update(ref(b), { [at("e1", "priceWas/k0")]: { price: 3429, by: "bob", at: 6 } }));
    await assertFails(update(ref(b), priceTo(3600, { price: 3000 })));
    await assertFails(update(ref(db("uid-a")), priceTo(3600, { price: 3429 }, "alice")));
    await assertSucceeds(update(ref(b), priceTo(3600, { price: 3429 })));
    await assertFails(update(ref(db("uid-o")), { [at("e1", "priceWas/k1")]: null }));
    // A stay locked in keeps its nights; its name still changes.
    await assertFails(update(ref(db("uid-o")), { [at("e2", "to")]: "2027-02-23" }));
    await assertSucceeds(update(ref(b), { [at("e2", "name")]: "E2 new" }));
    // An edit never makes a removed stay again.
    await assertFails(update(ref(b), { [at("gone", "name")]: "Ghost" }));
  });

  it("47. lets any friend mark a stay unavailable under their own member and any friend take it off, never on a missing stay, and removing the stay takes the mark (exception 72)", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      set(ref(ctx.database(), paths.stayOption(T, "u1")), { url: "https://www.airbnb.com/rooms/u1", name: "U1", area: "Uluwatu", addedBy: "bob", at: 5 }),
    );
    const a = db("uid-a");
    await assertFails(set(ref(a, paths.stayUnavailable(T, "u1")), { by: "bob", at: 6 }));
    await assertFails(set(ref(a, paths.stayUnavailable(T, "nope")), { by: "alice", at: 6 }));
    await assertSucceeds(set(ref(a, paths.stayUnavailable(T, "u1")), { by: "alice", at: 6 }));
    await assertSucceeds(set(ref(db("uid-c"), paths.stayUnavailable(T, "u1")), null));
    await assertSucceeds(set(ref(a, paths.stayUnavailable(T, "u1")), { by: "alice", at: 7 }));
    const b = db("uid-b");
    await assertFails(update(ref(b), { [paths.stayOption(T, "u1")]: null, [paths.stayHearts(T, "u1")]: null }));
    await assertSucceeds(update(ref(b), { [paths.stayOption(T, "u1")]: null, [paths.stayHearts(T, "u1")]: null, [paths.stayUnavailable(T, "u1")]: null }));
  });

  it("48. lets a member count its own megaphone guide's opens one at a time, and set never for good, never on a missing member (exception 74)", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      update(ref(ctx.database(), paths.trip(T)), { "crew/members/gina": { name: "Gina", reply: "in", at: 1 }, "crew/devices/uid-g": "gina" }),
    );
    const tip = (memberId: string, field: string) => `${paths.memberField(T, memberId, "megaphoneTip")}/${field}`;
    const g = db("uid-g");
    await assertFails(set(ref(g, tip("gina", "opens")), 2));
    await assertSucceeds(set(ref(g, tip("gina", "opens")), 1));
    await assertSucceeds(set(ref(g, tip("gina", "opens")), 2));
    await assertFails(set(ref(g, tip("gina", "opens")), 1));
    await assertFails(set(ref(db("uid-a"), tip("gina", "opens")), 3));
    await assertSucceeds(set(ref(g, tip("gina", "never")), true));
    await assertFails(set(ref(g, tip("gina", "never")), null));
    // carl's device has no member record yet: a guide count alone is not a member.
    await assertFails(set(ref(db("uid-c"), tip("carl", "opens")), 1));
  });

  it("49. lets anyone read one short link, and nobody list or write them (exception 73)", async () => {
    await env.withSecurityRulesDisabled((ctx) => set(ref(ctx.database(), "links/abcde"), T));
    await assertSucceeds(get(ref(env.unauthenticatedContext().database(), "links/abcde")));
    await assertFails(get(ref(db("uid-a"), "links")));
    await assertFails(set(ref(db("uid-o"), "links/zzzzz"), T));
  });

  it("50. lets an organizer lock in a second stay of one bucket beside the first and unlock one alone, still refusing a lock made on an old lockRev (exception 75)", async () => {
    const rev = 10;
    await env.withSecurityRulesDisabled((ctx) =>
      update(ref(ctx.database(), paths.trip(T)), {
        "stay/lockRev": rev,
        "crew/devices/uid-q": "quinn",
        "crew/organizers/uid-q": true,
        "stay/options/v1": { city: "Bali", from: "2027-02-15", to: "2027-02-22", url: "https://www.airbnb.com/rooms/51", name: "Villa 3BR", area: "Kuta", guests: 5, addedBy: "bob", at: 5 },
        "stay/options/v2": { city: "Bali", from: "2027-02-15", to: "2027-02-22", url: "https://www.airbnb.com/rooms/52", name: "Flat", area: "Kuta", guests: 3, addedBy: "bob", at: 6 },
        "stay/options/v3": { city: "Bali", from: "2027-02-15", to: "2027-02-22", url: "https://www.airbnb.com/rooms/53", name: "Room", area: "Kuta", addedBy: "bob", at: 7 },
        "stay/options/v4": { city: "Bali", from: "2027-02-15", to: "2027-02-22", url: "https://www.airbnb.com/rooms/54", name: "Hostel", area: "Kuta", addedBy: "bob", at: 8 },
      }),
    );
    const o = db("uid-o");
    const q = db("uid-q");
    const lock = (stayId: string, next: number) => ({ [paths.stayLock(T, stayId)]: { by: "olga", at: 8 }, [paths.stayLockRev(T)]: next });
    await assertSucceeds(update(ref(o), lock("v1", rev + 1)));
    // The second stay of the same nights locks in with the first still there.
    await assertSucceeds(update(ref(o), lock("v2", rev + 2)));
    // Two organizers lock two stays at once, both on the same lockRev: the second is refused.
    await assertSucceeds(update(ref(o), lock("v3", rev + 3)));
    await assertFails(update(ref(q), lock("v4", rev + 3)));
    // "Change" on one stay unlocks it alone; the others stay locked.
    await assertSucceeds(update(ref(q), { [paths.stayLock(T, "v3")]: null, [paths.stayLockRev(T)]: rev + 4 }));
    const locks = (await get(ref(o, `${paths.trip(T)}/stay/locks`))).val() ?? {};
    if (!locks.v1 || !locks.v2 || locks.v3) throw new Error(`expected v1 and v2 locked, v3 not: ${JSON.stringify(locks)}`);
  });
});
