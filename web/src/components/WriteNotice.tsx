import type { WriteFailure, WriteResult } from "../lib/db";
import { Notice } from "./Notice";
import { failureWords, waitWords } from "./noticeWords";

interface WriteNoticeProps {
  /** Why the last write did not land, or its result; nothing, or a write that landed, shows no failure. */
  failure?: WriteFailure | WriteResult | null;
  /** Whether a write the friend waits on has had no answer for 5 seconds. */
  slow?: boolean;
}

/**
 * The one notice under a write: the failure, or why a slow write waits.
 * A failure outranks the wait. A slow write says "No connection" only while
 * the page is offline (lib/connection.ts), else "Still saving…"; either way
 * it lands when it can.
 *
 * Inputs: the failure, and whether the write is slow.
 * Output: the notice, or nothing.
 * Examples (checked on the emulator):
 *   <WriteNotice failure="refused" />                    → "This was not saved."
 *   <WriteNotice slow />                                 → "Still saving…" (never "No connection"; owner, 16 Dec 2026)
 */
export function WriteNotice({ failure, slow = false }: WriteNoticeProps) {
  const reason = typeof failure === "string" ? failure : failure && !failure.ok ? failure.reason : null;
  if (reason) return <Notice>{failureWords(reason)}</Notice>;
  return slow ? <Notice>{waitWords()}</Notice> : null;
}
