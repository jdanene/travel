// The header examples of blast.mjs: the request, who gets a text, the cap
// check, and one whole send against a fake database and a fake SMS client.
// Fictional numbers only. Run: node --test services/travel-texts/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { nextCount, readRequest, recipients, smsText, textCrew } from "./blast.mjs";

test("readRequest trims the message and refuses one over 300 characters", () => {
  assert.deepEqual(readRequest({ tripId: "t1", message: " Hi ", audience: "in" }), { ok: true, tripId: "t1", message: "Hi", audience: "in", memberIds: null });
  assert.deepEqual(readRequest({ tripId: "t1", message: "x".repeat(301), audience: "all" }), { ok: false });
});

test("smsText signs the message, with the trip's intro line only when asked", () => {
  assert.equal(smsText("Bali", "Flights are booked!", "t1", "Olga"), "Olga: Flights are booked!");
  assert.equal(smsText("Bali", "Flights are booked!", "t1", "Olga", true), "Bali trip group text. Reply here to message everyone. travel-ca8f9.web.app/trip/t1 Reply STOP to opt out.\nOlga: Flights are booked!");
  assert.equal(smsText("Bali", "Flights are booked!", "t1"), "Flights are booked!");
});

test("recipients picks by reply, and a re-send only the ids that have a number", () => {
  const phones = { rb: { e164: "+14155550101" }, lc: { e164: "+14155550102" } };
  assert.deepEqual(recipients("maybe", phones, { rb: { reply: "in" }, lc: { reply: "maybe" } }, null), ["lc"]);
  assert.deepEqual(recipients("all", phones, {}, ["lc", "zz"]), ["lc"]);
});

test("nextCount allows a fifth text in a day and refuses a sixth", () => {
  assert.deepEqual(nextCount(null), { ok: true, texts: 1 });
  assert.deepEqual(nextCount({ texts: 4 }), { ok: true, texts: 5 });
  assert.deepEqual(nextCount({ texts: 5 }), { ok: false });
});

/** A fake Realtime Database REST API over `data`; a write needs the ETag of the value it replaces. */
function fakeDatabase(data) {
  return async (url, init = {}) => {
    const path = new URL(url).pathname.replace(/^\//, "").replace(/\.json$/, "").split("/");
    const read = () => path.reduce((node, key) => node?.[key], data) ?? null;
    if (init.method === "PUT") {
      if (init.headers["if-match"] !== JSON.stringify(read())) return new Response("", { status: 412 });
      const parent = path.slice(0, -1).reduce((node, key) => (node[key] ??= {}), data);
      parent[path.at(-1)] = JSON.parse(init.body);
      return new Response(init.body);
    }
    return new Response(JSON.stringify(read()), { headers: { etag: JSON.stringify(read()) } });
  };
}

const run = (data, uid, send, onlyTo, admin) =>
  textCrew(
    { token: "tok", body: { tripId: "t1", message: "Flights are booked!", audience: "all" } },
    { verify: async () => ({ ok: true, uid }), fetchFn: fakeDatabase(data), send, onlyTo, admin, now: () => Date.UTC(2027, 1, 1, 12) },
  );
const trip = (textLog) => ({
  trips: { t1: { info: { name: "Bali · Koh Phangan" }, crew: { organizers: { "uid-o": true }, devices: { "uid-m": "rb" }, members: { rb: { name: "RB", reply: "in" }, lc: { reply: "maybe" } } } } },
  tripSecrets: { t1: { phones: { rb: { e164: "+14155550101" }, lc: { e164: "+14155550102" } }, textLog } },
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
  assert.equal(answer.body.textsToday, 1);
  assert.equal(data.tripSecrets.t1.textLog["2027-02-01"].texts, 1);
  assert.equal(sent[0], "Bali · Koh Phangan trip group text. Reply here to message everyone. travel-ca8f9.web.app/trip/t1 Reply STOP to opt out.\nFlights are booked!");
  // A member who is not an organizer may send; the text carries their name.
  const fromMember = [];
  await run(trip({}), "uid-m", async (e164, text) => (fromMember.push(text), { status: "sent" }));
  assert.equal(fromMember[0], "Bali · Koh Phangan trip group text. Reply here to message everyone. travel-ca8f9.web.app/trip/t1 Reply STOP to opt out.\nRB: Flights are booked!");
});

test("textCrew sends nothing for a device that has not joined, or after five sends today", async () => {
  const send = async () => assert.fail("nothing may be sent");
  assert.deepEqual((await run(trip({}), "uid-a", send)).body, { ok: false, sent: false, reason: "not_member" });
  const capped = await run(trip({ "2027-02-01": { texts: 5, at: 1 } }), "uid-o", send);
  assert.deepEqual([capped.status, capped.body.reason], [429, "daily_cap"]);
});

test("textCrew in test mode texts only the listed numbers and still counts the send", async () => {
  const data = trip({});
  const answer = await run(data, "uid-o", async () => ({ status: "sent" }), ["+14155550102"]);
  assert.deepEqual(answer.body.results, [{ memberId: "lc", status: "sent" }, { memberId: "rb", status: "refused", reason: "TEST_ONLY" }]);
  assert.equal(data.tripSecrets.t1.textLog["2027-02-01"].texts, 1);
});

test("the intro goes once per number: kept after a sent text, sent again after a failed one", async () => {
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
  // lc, then rb, each time: lc's second text is plain; rb, refused, gets the intro again.
  assert.deepEqual(texts.map((t) => t.includes("group text")), [true, true, false, true]);
});
