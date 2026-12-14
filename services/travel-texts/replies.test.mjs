import assert from "node:assert/strict";
import test from "node:test";
import { handleReply, readInbound } from "./replies.mjs";

// Fictional 555 numbers only: the repo is public.
const RB = "+14155550101";
const LC = "+14155550102";
const KA = "+14155550103";

/** A fake admin client over a plain object, as server.mjs's get / post / put. */
function fakeDb(data) {
  const at = (path) => path.split("/").reduce((node, key) => node?.[key], data);
  const set = (path, value) => {
    const keys = path.split("/");
    const parent = keys.slice(0, -1).reduce((node, key) => (node[key] ??= {}), data);
    parent[keys.at(-1)] = value;
  };
  let id = 0;
  return {
    get: async (path) => ({ ok: true, value: at(path) ?? null }),
    put: async (path, value) => (set(path, value), { ok: true }),
    post: async (path, value) => (set(`${path}/p${++id}`, value), { ok: true, name: `p${id}` }),
  };
}

const world = () => ({
  trips: { t1: { info: { name: "Bali" }, crew: { members: { rb: { name: "RB" }, lc: { name: "LC" }, ka: { name: "KA" } } } } },
  tripSecrets: { t1: { phones: { rb: { e164: RB }, lc: { e164: LC }, ka: { e164: KA } } } },
});

const reply = async (data, body, { from = RB, at = 10_000, onlyTo } = {}) => {
  const sent = [];
  const out = await handleReply({ from, body }, { db: fakeDb(data), send: async (e164, text) => (sent.push([e164, text]), { status: "sent" }), onlyTo, now: () => at });
  return { out, sent };
};

test("readInbound reads an SNS record and refuses one it cannot", () => {
  assert.deepEqual(readInbound({ Sns: { Message: JSON.stringify({ originationNumber: RB, messageBody: " Hi " }) } }), { from: RB, body: "Hi" });
  assert.equal(readInbound({ Sns: { Message: "not json" } }), null);
});

test("a reply posts as its member and echoes to the others, not the sender", async () => {
  const data = world();
  const { out, sent } = await reply(data, "On my way");
  assert.deepEqual(out, [{ tripId: "t1", result: "posted" }]);
  assert.deepEqual(data.trips.t1.activity.p1, { kind: "post", by: "rb", at: 10_000, text: "On my way" });
  assert.deepEqual(sent.map(([e164]) => e164), [LC, KA]);
  assert.equal(sent[0][1], "Bali trip group text. Reply here to message everyone. travel-ca8f9.web.app/trip/t1 Reply STOP to opt out.\nRB: On my way");
  assert.deepEqual(data.tripSecrets.t1.introduced, { lc: true, ka: true });
  // The next echo to them is just the line.
  assert.equal((await reply(data, "Here", { at: 20_000 })).sent[0][1], "RB: Here");
});

test("an unknown number and STOP do nothing", async () => {
  assert.deepEqual((await reply(world(), "Hi", { from: "+14155550199" })).out, []);
  const stop = await reply(world(), "STOP");
  assert.deepEqual([stop.out, stop.sent], [[], []]);
});

test("the same words again, or a reply within 1 s, is dropped; a new one later goes", async () => {
  const data = world();
  await reply(data, "On my way", { at: 10_000 });
  assert.equal((await reply(data, "On my way", { at: 20_000 })).out[0].result, "duplicate");
  assert.equal((await reply(data, "Here", { at: 10_500 })).out[0].result, "too_soon");
  assert.equal((await reply(data, "Here", { at: 11_500 })).out[0].result, "posted");
});

test("test mode echoes only to the listed numbers", async () => {
  const { sent } = await reply(world(), "Hi", { onlyTo: [KA] });
  assert.deepEqual(sent.map(([e164]) => e164), [KA]);
});
