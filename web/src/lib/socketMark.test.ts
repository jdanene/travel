import { afterEach, describe, expect, it, vi } from "vitest";
import { unmarkOnLeave } from "./socketMark";

// The header examples of unmarkOnLeave(), one test each. A bare window with a Map for localStorage stands in for the
// browser's; the read stands in for the SDK, which writes the mark as its socket opens.
const MARK = "firebase:previous_websocket_failure";
const page = (marked: boolean) => {
  const items = new Map<string, string>(marked ? [[MARK, "true"]] : []);
  const localStorage = { getItem: (key: string) => items.get(key) ?? null, removeItem: (key: string) => items.delete(key) };
  vi.stubGlobal("window", Object.assign(new EventTarget(), { localStorage }));
  return items;
};
const leave = () => window.dispatchEvent(new Event("pagehide"));

afterEach(() => vi.unstubAllGlobals());

describe("unmarkOnLeave", () => {
  it("takes back the mark when the page is left mid-read", () => {
    const items = page(false);
    void unmarkOnLeave(() => (items.set(MARK, "true"), new Promise<never>(() => {})));
    leave();
    expect(items.has(MARK)).toBe(false);
  });

  it("leaves the SDK's verdict once the read has ended", async () => {
    const items = page(false);
    expect(await unmarkOnLeave(async () => (items.set(MARK, "true"), "trip"))).toBe("trip");
    leave();
    expect(items.has(MARK)).toBe(true);
  });

  it("keeps a mark that was there before the read", () => {
    const items = page(true);
    void unmarkOnLeave(() => new Promise<never>(() => {}));
    leave();
    expect(items.has(MARK)).toBe(true);
  });

  it("runs the read alone where storage is blocked", async () => {
    vi.stubGlobal("window", Object.defineProperty(new EventTarget(), "localStorage", { get: () => { throw new Error("SecurityError"); } }));
    expect(await unmarkOnLeave(async () => "trip")).toBe("trip");
  });
});
