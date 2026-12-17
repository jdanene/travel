// The header examples of blast.mjs: the request, who gets a text, the cap
// check, and one whole send against a fake database and a fake SMS client.
// Fictional numbers only. Run: node --test services/travel-texts/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { gsmName, introText, markTexted, pacedSend, readRequest, recipients, smsText, textCrew } from "./blast.mjs";

test("readRequest trims the message and refuses one over 300 characters", () => {
  assert.deepEqual(readRequest({ tripId: "t1", message: " Hi ", audience: "in" }), { ok: true, tripId: "t1", message: "Hi", audience: "in", memberIds: null, activityId: null });
  assert.deepEqual(readRequest({ tripId: "t1", message: "x".repeat(301), audience: "all" }), { ok: false });
});

test("smsText signs the message; introText is the header, GSM-7 and one part long", () => {
  assert.equal(smsText("Flights are booked!", "Olga"), "Olga: Flights are booked!");
  assert.equal(smsText("Flights are booked!"), "Flights are booked!");
  const header = introText("Bali · Koh Phangan", "travel-ca8f9.web.app/t/abcde");
  assert.equal(header, "Bali & Koh Phangan trip: texts from your crew come from this number. Open the trip to message everyone: travel-ca8f9.web.app/t/abcde Reply STOP to opt out.");
  assert.ok(header.length <= 160);
  assert.equal(gsmName("Bali · Koh Phangan 🌴"), "Bali & Koh Phangan");
  assert.ok(introText("A very long trip name that goes on and on", "travel-ca8f9.web.app/t/abcde").length <= 160);
});

test("recipients picks by reply, and a re-send only the ids that have a number", () => {
  const phones = { rb: { e164: "+14155550101" }, lc: { e164: "+14155550102" } };
  assert.deepEqual(recipients("maybe", phones, { rb: { reply: "in" }, lc: { reply: "maybe" } }, null), ["lc"]);
  assert.deepEqual(recipients("all", phones, {}, ["lc", "zz"]), ["lc"]);
});

/** A fake Realtime Database REST API over `data`, for reads (the caller's token writes nothing now). */
function fakeDatabase(data) {
  return async (url) => {
    const path = new URL(url).pathname.replace(/^\//, "").replace(/\.json$/, "").split("/");
    return new Response(JSON.stringify(path.reduce((node, key) => node?.[key], data) ?? null));
  };
}

const run = (data, uid, send, onlyTo, admin) =>
  textCrew(
    { token: "tok", body: { tripId: "t1", message: "Flights are booked!", audience: "all" } },
    { verify: async () => ({ ok: true, uid }), fetchFn: fakeDatabase(data), send, onlyTo, admin, now: () => Date.UTC(2027, 1, 1, 12) },
  );
const trip = () => ({
  trips: { t1: { info: { name: "Bali · Koh Phangan" }, crew: { organizers: { "uid-o": true }, devices: { "uid-m": "rb" }, members: { rb: { name: "RB", reply: "in" }, lc: { reply: "maybe" } } } } },
  tripSecrets: { t1: { phones: { rb: { e164: "+14155550101" }, lc: { e164: "+14155550102" } } } },
});

test("textCrew sends to each number, reports each result and counts the send", async () => {
  const data = trip({});
  const sent = [];
  const send = async (e164, text) => {
    sent.push(text);
    return e164.endsWith("0102") ? { status: "sent" } : { status: "refused", reason: "DESTINATION_PHONE_NUMBER_OPTED_OUT" };
  };
  const answer = await run(data, "uid-o", send);
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.body.results, [
    { memberId: "lc", status: "sent" },
    { memberId: "rb", status: "refused", reason: "DESTINATION_PHONE_NUMBER_OPTED_OUT" },
  ]);
  // lc: the header, then the message; rb's header is refused, so rb gets no message.
  assert.deepEqual(sent, ["Bali & Koh Phangan trip: texts from your crew come from this number. Open the trip to message everyone: travel-ca8f9.web.app/trip/t1 Reply STOP to opt out.", "Flights are booked!", "Bali & Koh Phangan trip: texts from your crew come from this number. Open the trip to message everyone: travel-ca8f9.web.app/trip/t1 Reply STOP to opt out."]);
  // A member who is not an organizer may send; the text carries their name.
  const fromMember = [];
  await run(trip({}), "uid-m", async (e164, text) => (fromMember.push(text), { status: "sent" }));
  assert.equal(fromMember[1], "RB: Flights are booked!");
});

test("textCrew sends nothing for a device that has not joined", async () => {
  const send = async () => assert.fail("nothing may be sent");
  assert.deepEqual((await run(trip({}), "uid-a", send)).body, { ok: false, sent: false, reason: "not_member" });
});

test("textCrew in test mode texts only the listed numbers", async () => {
  const data = trip({});
  const answer = await run(data, "uid-o", async () => ({ status: "sent" }), ["+14155550102"]);
  assert.deepEqual(answer.body.results, [{ memberId: "lc", status: "sent" }, { memberId: "rb", status: "refused", reason: "TEST_ONLY" }]);
});

test("the header goes once per number: kept once sent, sent again after a refused one", async () => {
  const data = trip({});
  const at = (path) => path.split("/").reduce((node, key) => node?.[key], data);
  const admin = {
    get: async (path) => ({ ok: true, value: at(path) ?? null }),
    put: async (path, value) => {
      const keys = path.split("/");
      keys.slice(0, -1).reduce((node, key) => (node[key] ??= {}), data)[keys.at(-1)] = value;
      return { ok: true };
    },
  };
  const texts = [];
  const send = async (e164, text) => (texts.push(text), e164.endsWith("0102") ? { status: "sent" } : { status: "refused", reason: "X" });
  await run(data, "uid-m", send, undefined, admin);
  await run(data, "uid-m", send, undefined, admin);
  assert.deepEqual(data.tripSecrets.t1.introduced, { lc: true });
  // First send: lc header + message, rb header (refused). Second: lc message only, rb header again.
  assert.deepEqual(texts.map((t) => t.includes("Reply STOP")), [true, false, true, false, true]);
});

test("markTexted marks the post once a text went, and only a post that is there", async () => {
  const data = { trips: { t1: { activity: { p1: { kind: "post" } } } } };
  const puts = [];
  const admin = { get: async (path) => ({ ok: true, value: path.split("/").reduce((n, k) => n?.[k], data) ?? null }), put: async (path) => (puts.push(path), { ok: true }) };
  await markTexted(admin, "t1", "p1", [{ status: "refused" }]);
  await markTexted(admin, "t1", "p2", [{ status: "sent" }]);
  await markTexted(admin, "t1", "p1", [{ status: "refused" }, { status: "sent" }]);
  assert.deepEqual(puts, ["trips/t1/activity/p1/texted"]);
});

test("pacedSend spaces texts out and tries a throttled one again", async () => {
  const waits = [];
  const answers = [{ status: "sent" }, { status: "refused", reason: "ThrottlingException" }, { status: "sent" }];
  const send = pacedSend(async () => answers.shift(), async (ms) => void waits.push(ms), 1000);
  assert.deepEqual(await send("+15555550100", "a"), { status: "sent" });
  assert.deepEqual(await send("+15555550101", "b"), { status: "sent" });
  assert.equal(answers.length, 0);
  assert.deepEqual(waits, [1000, 2000]);
});
