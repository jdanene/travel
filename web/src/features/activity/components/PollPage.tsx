import { useState } from "react";
import { Notice } from "../../../components/Notice";
import type { ActivityEntry, MemberId } from "../../../types/trip";
import { vote } from "../api/activity";
import { Head, Who, type Viewer } from "./Entries";
import { EditPoll, PollBox } from "./Poll";
import "./Activity.css";

interface PollPageProps {
  tripId: string;
  pollId: string;
  entry: ActivityEntry | undefined;
  votes: Record<MemberId, number> | undefined;
  /** Who is looking; null for a visitor who has not joined. */
  viewer: Viewer | null;
}

/**
 * One poll on its own page (owner, 1 Dec 2026: "i want to share the poll
 * stand alone", "any poll"): the poll as the Feed draws it, in the Feed's
 * card, with nothing else of the Feed. A member votes here, under the
 * name of who asked. A visitor sees no friend's face, name or vote, as the
 * link may be forwarded (exception 33).
 *
 * The page holds "Edit poll", so a member's sheet stays open with its words
 * when the poll is deleted under it.
 *
 * Inputs: the trip, the poll's id, its line and votes, and the viewer or null.
 * Output: the card; or one notice when the poll is gone.
 * Examples (checked on the emulator at 390 px and 1650 px):
 *   a member taps "Hotel"     → the check, the bar and "1 of 3 voted" at once, and in the Feed
 *   a visitor                 → the question, the options as plain lines, "Join the trip to vote"
 *   a deleted poll, or a post → "This poll was removed."
 *   a refused vote            → "That did not save. Try again."
 */
export function PollPage({ tripId, pollId, entry, votes, viewer }: PollPageProps) {
  const [problem, setProblem] = useState(false);
  // The poll as it was when "Edit poll" opened. The sheet is the second child of both returns, so it keeps its words when the card turns into the notice.
  const [opened, setOpened] = useState<ActivityEntry | null>(null);
  const editor = opened && viewer && <EditPoll tripId={tripId} id={pollId} memberId={viewer.memberId} opened={opened} now={entry} votes={votes} onClose={() => setOpened(null)} />;
  if (entry?.kind !== "poll" || !entry.options)
    return (
      <>
        <Notice>This poll was removed.</Notice>
        {editor}
      </>
    );

  const box = (
    <PollBox
      tripId={tripId}
      id={pollId}
      entry={entry}
      votes={votes}
      viewer={viewer}
      onVote={(index) => viewer && void vote(tripId, pollId, viewer.memberId, index).then((result) => setProblem(!result.ok))}
      onEdit={() => setOpened(entry)}
    />
  );
  return (
    <>
      <section className="feedcard poll-page" aria-label="Poll">
        {viewer ? (
          <div className="row">
            <Who viewer={viewer} id={entry.by} />
            <div className="row-body">
              <Head name={entry.by ? (viewer.names[entry.by] ?? entry.by) : ""} at={entry.at} viewer={viewer} />
            </div>
          </div>
        ) : null}
        {box}
        {problem && (
          <p className="msg-error" role="alert">
            That did not save. Try again.
          </p>
        )}
      </section>
      {editor}
    </>
  );
}
