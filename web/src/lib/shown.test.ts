import { afterEach, describe, expect, it, vi } from "vitest";
import { whenShown } from "./shown";

// whenShown() holds the stamp's entrance, every write, the events check and the map's warm-up on a page the
// splash prerendered. The tests stand in a bare document for the browser's.
const page = (prerendering?: boolean) => vi.stubGlobal("document", Object.assign(new EventTarget(), { prerendering }));
const settled = async (promise: Promise<void>) => {
  let done = false;
  void promise.then(() => (done = true));
  await new Promise((tick) => setTimeout(tick, 0));
  return done;
};

afterEach(() => vi.unstubAllGlobals());

describe("whenShown", () => {
  it("lets a normal load go at once", async () => {
    page(undefined);
    expect(await settled(whenShown())).toBe(true);
  });

  it("holds a prerendered page until the tap shows it", async () => {
    page(true);
    const shown = whenShown();
    expect(await settled(shown)).toBe(false);
    document.dispatchEvent(new Event("prerenderingchange"));
    expect(await settled(shown)).toBe(true);
  });
});
