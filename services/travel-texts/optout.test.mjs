import assert from "node:assert/strict";
import test from "node:test";
import { optCall } from "./optout.mjs";

// Fictional 555 numbers only: the repo is public.
const RB = "+14155550101";
const data = { trips: { t1: { crew: { devices: { "uid-rb": "rb", "uid-lc": "lc" } } } }, tripSecrets: { t1: { phones: { rb: { e164: RB }, lc: { e164: "+14155550102" } } } } };
const fetchFn = async (url) => {
  const path = new URL(url).pathname.replace(/\.json$/, "").slice(1).split("/");
  return new Response(JSON.stringify(path.reduce((node, key) => node?.[key], data) ?? null));
};

const call = (uid, action, list) =>
  optCall(
    { token: "tok", body: { action, tripId: "t1" } },
    { verify: async () => ({ ok: true, uid }), fetchFn, optOut: { isOut: async (e164) => list.has(e164), remove: async (e164) => void list.delete(e164) } },
  );

test("a member sees and clears only their own number on the opt-out list", async () => {
  const list = new Set([RB, "+14155550102"]);
  assert.deepEqual((await call("uid-rb", "optStatus", list)).body, { ok: true, optedOut: true });
  assert.deepEqual((await call("uid-rb", "optIn", list)).body, { ok: true, optedOut: false });
  assert.deepEqual([...list], ["+14155550102"]);
});

test("a device that has not joined changes nothing", async () => {
  const list = new Set([RB]);
  assert.deepEqual((await call("uid-x", "optIn", list)).body, { ok: false, reason: "not_member" });
  assert.deepEqual([...list], [RB]);
});
