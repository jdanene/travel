import { describe, expect, it } from "vitest";
import { withHeard } from "./useDictation";

// The header examples of withHeard.
describe("withHeard", () => {
  it("spaces heard words between the text either side of the cursor", () => {
    expect(withHeard("Flights", "are", " booked", 300)).toEqual({ text: "Flights are booked", full: false });
    expect(withHeard("", "  hi  there ", "", 300)).toEqual({ text: "hi there", full: false });
  });

  it("cuts the words at the limit and says so", () => {
    expect(withHeard("abcd", "efgh", "", 7)).toEqual({ text: "abcd ef", full: true });
  });
});
