import assert from "node:assert/strict";
import test from "node:test";
import { newCode, shortLink } from "./links.mjs";

/** A fake admin client over a plain object. */
const fakeAdmin = (data) => {
  const at = (path) => path.split("/").reduce((node, key) => node?.[key], data);
  return {
    get: async (path) => ({ ok: true, value: at(path) ?? null }),
    put: async (path, value) => {
      const keys = path.split("/");
      keys.slice(0, -1).reduce((node, key) => (node[key] ??= {}), data)[keys.at(-1)] = value;
      return { ok: true };
    },
  };
};

test("newCode makes 5 characters from the plain alphabet", () => {
  assert.equal(newCode(() => 0), "aaaaa");
  assert.match(newCode(), /^[a-hj-km-np-z2-9]{5}$/);
});

test("shortLink makes a code once, skips a taken one, and keeps it", async () => {
  const data = { links: { aaaaa: "other" } };
  const picks = [0, 0, 0, 0, 0, 1, 1, 1, 1, 1];
  const admin = fakeAdmin(data);
  assert.equal(await shortLink(admin, "t1", () => picks.shift()), "travel-ca8f9.web.app/t/bbbbb");
  assert.deepEqual([data.links.bbbbb, data.tripSecrets.t1.shortCode], ["t1", "bbbbb"]);
  assert.equal(await shortLink(admin, "t1", () => assert.fail("no new code")), "travel-ca8f9.web.app/t/bbbbb");
  assert.equal(await shortLink(null, "t1"), "travel-ca8f9.web.app/trip/t1");
});
