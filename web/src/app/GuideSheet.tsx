import { useEffect, useMemo, useRef, useState } from "react";
import { Sheet } from "../components/Sheet";
import { markGuideSeen } from "../features/crew/api/crew";
import { COVERED_ATTRIBUTE, covered } from "../lib/shown";
import type { Member, MemberId, Trip } from "../types/trip";
import { modules, type ModuleId } from "./lib/modules";
import "./GuideSheet.css";

/** What a friend does in each module, one line each, in the app's own words (exception 74). */
const MODULE_LINES: Record<ModuleId, string> = {
  dates: "Vote Yes, Maybe or No on each range, or add your own.",
  stay: "Add a place from its Airbnb link, and heart the ones you like.",
  parties: "See who plays where, and tap “I'm in” on the nights you'll go.",
  links: "Share TikToks and Instas.",
  map: "See every stay and event, and add your own spots.",
};

/**
 * How long the page stands in sight before the guide comes up: the stamp lands and the "I'm in" confetti
 * (1.4 s) falls first, so the friend sees the trip before the guide covers part of it.
 */
const BEAT_MS = 1500;

/**
 * The first-visit guide (design exception 74; owner, 14 Dec 2026: "we
 * want some short of thing when people first come in that explains what
 * they can do and they can exit that out with a got it"): one sheet that
 * names what a friend can do, one line per part of the home page, in the
 * home page's order, and one "Got it" button.
 *
 * It shows once per member and trip: the first time a member is on the
 * trip page, after joining or on a device that joined before it shipped.
 * It waits until the page is in sight (the splash has lifted, exception 64)
 * and no other sheet is open, then a beat more. "Got it", the close mark,
 * a tap outside and Escape all close it and count as seen: the member's
 * record keeps it, so no phone of theirs shows it again, and this phone
 * keeps it too, for a write that is refused or still waiting. Back to the
 * splash while it is up puts it away unseen; the next lift brings it back.
 *
 * Inputs: the trip, this device's member (joined) and its id, and whether
 * this device is an organizer, which adds one line for what only they do.
 * Output: the sheet; once it is seen, a closed sheet that never opens, so
 * a close in progress still ends as the other sheets' closes do.
 * Examples (checked on the emulator at 390 px and 1650 px):
 *   a new friend taps "I'm in" and joins → the home page, then the guide: "Your reply", "Potential dates", "Stay", "Events", "Links", "Map", "Feed"
 *   "Got it", then a reload               → the splash, then the home page with no guide
 *   the same member on a second browser   → no guide
 *   an organizer                          → one more line, "Organizer"
 *   the dates confirmed                   → no "Potential dates" line: the dates sit under the title
 */
export function GuideSheet({ tripId, trip, memberId, member, organizer }: { tripId: string; trip: Trip; memberId: MemberId; member: Member; organizer: boolean }) {
  const keptHere = useMemo(() => keptSeen(tripId, memberId), [tripId, memberId]);
  const [closed, setClosed] = useState(false);
  const wanted = member.seenGuide !== true && !keptHere && !closed;
  const inSight = useClearMoment(wanted);
  // Once up it stays through later trip changes; only the splash coming back puts it away, unseen.
  const open = wanted && inSight;
  const done = useRef(false);

  // "Got it", the close mark, a tap outside, Escape, and the dialog's own close event all land here, often twice.
  const close = () => {
    if (done.current) return;
    done.current = true;
    setClosed(true);
    keepSeen(tripId, memberId);
    if (member.seenGuide !== true) void markGuideSeen(tripId, memberId);
  };

  const rows = modules(trip, memberId).filter((module) => !module.inFlyer);
  return (
    <Sheet open={open} title="What you can do here" onClose={() => open && close()}>
      <dl className="guide">
        <div>
          <dt>Your reply</dt>
          <dd>Hold “I'm in”, “Maybe” or “Can't” to change it.</dd>
        </div>
        {rows.map((module) => (
          <div key={module.id}>
            <dt>{module.name}</dt>
            <dd>{MODULE_LINES[module.id]}</dd>
          </div>
        ))}
        <div>
          <dt>Feed</dt>
          <dd>Chat, post photos and GIFs, and start a poll.</dd>
        </div>
        {organizer && (
          <div>
            <dt>Organizer</dt>
            <dd>Invite friends, text the crew, confirm the dates and lock in a stay.</dd>
          </div>
        )}
      </dl>
      <button type="button" className="btn" onClick={close}>
        Got it
      </button>
    </Sheet>
  );
}

/**
 * Says when the page is clear for the guide: in sight, with no other sheet
 * open, for a beat. It watches the splash's mark on <html> and every
 * dialog's open state, so Back to the splash, or a sheet that opens first,
 * holds it back.
 * Inputs: wanted — false stops the watch.
 * Output: true while the page is clear.
 * Examples (checked on the emulator):
 *   the trip under the splash      → false; "OPEN THE TRIP", then 1.5 s → true
 *   the join sheet still closing   → true 1.5 s after it has closed
 *   Back to the splash             → false at once
 */
function useClearMoment(wanted: boolean): boolean {
  const [clear, setClear] = useState(false);
  useEffect(() => {
    if (!wanted) return setClear(false);
    let beat: number | undefined;
    let free: boolean | null = null;
    // Acts only when the page turns clear or stops being clear; the guide's own dialog does not count.
    const check = () => {
      const now = !covered() && !otherSheetOpen();
      if (now === free) return;
      free = now;
      window.clearTimeout(beat);
      if (now) beat = window.setTimeout(() => setClear(true), BEAT_MS);
      else setClear(false);
    };
    check();
    // The splash's mark, a dialog opening or closing, and a dialog that leaves the page with its component.
    const watch = new MutationObserver(check);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: [COVERED_ATTRIBUTE] });
    watch.observe(document.body, { attributes: true, attributeFilter: ["open"], childList: true, subtree: true });
    return () => {
      watch.disconnect();
      window.clearTimeout(beat);
    };
  }, [wanted]);
  return clear;
}

/** True when a dialog other than the guide is open: a sheet, the emoji panel, a picture. */
function otherSheetOpen(): boolean {
  return [...document.querySelectorAll("dialog[open]")].some((dialog) => !dialog.querySelector(".guide"));
}

/** This phone's own record of the guide, for a member whose write was refused or has not landed. */
const keyOf = (tripId: string, memberId: MemberId) => `travel.guide.${tripId}.${memberId}`;

function keptSeen(tripId: string, memberId: MemberId): boolean {
  try {
    return window.localStorage.getItem(keyOf(tripId, memberId)) === "1";
  } catch {
    return false;
  }
}

function keepSeen(tripId: string, memberId: MemberId): void {
  try {
    window.localStorage.setItem(keyOf(tripId, memberId), "1");
  } catch {
    // Blocked storage: the member's record still keeps it once the write lands.
  }
}
