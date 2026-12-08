import { expect, test } from "vitest";
import { failureWords, tripFailureWords, waitWords } from "./noticeWords";

// The header examples: a failed write is never "No connection"; a refusal may carry its own words.
test("failureWords", () => {
  expect(failureWords("failed")).toBe("This was not saved.");
  expect(failureWords("refused", "Join the trip to make tags.")).toBe("Join the trip to make tags.");
  expect(failureWords("failed", "Join the trip to make tags.")).toBe("This was not saved.");
});

test("waitWords", () => {
  expect(waitWords(true)).toBe("No connection");
  expect(waitWords(false)).toBe("Still saving…");
});

test("tripFailureWords", () => {
  expect(tripFailureWords("auth/network-request-failed")).toBe("No connection");
  expect(tripFailureWords("PERMISSION_DENIED")).toBe("The trip did not load.");
});
