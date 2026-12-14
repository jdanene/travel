import { useEffect, useRef, useState, type ReactNode } from "react";
import { Face, type Person } from "../../../components/Avatars";
import { ConfirmAsk } from "../../../components/ConfirmAsk";
import { Icon } from "../../../components/Icon";
import type { ActivityEntry, ActivityReply, MemberId } from "../../../types/trip";
import { lineWords, whenLabels } from "../lib/lines";
import { Pictures } from "./Pictures";
import { MessageText } from "./Player";
import { PollBox } from "./Poll";

/** What every entry needs to draw its people and its time. */
export interface Viewer {
  memberId: MemberId;
  isOrganizer: boolean;
  /** Member id to name; an unknown id draws as itself. */
  names: Record<MemberId, string>;
  /** How many friends replied, for "5 of 8 voted". */
  crewSize: number;
  now: number;
}

const person = (viewer: Viewer, id: MemberId): Person => ({ id, name: viewer.names[id] ?? id });
const faceClass = (viewer: Viewer, id: MemberId) => (id === viewer.memberId ? "you" : "");

/** A member's circle: their photo, else their initials, in their own colour. */
export function Who({ viewer, id }: { viewer: Viewer; id: MemberId | undefined }) {
  if (!id)
    return (
      <span className="av sys" aria-hidden="true">
        <Icon name="spark" size={16} />
      </span>
    );
  return <Face person={person(viewer, id)} className={faceClass(viewer, id)} />;
}

/** The name and the time on one line, as Discord's message header. */
export function Head({ name, at, viewer, sending = false, entry, children }: { name: string; at: number; viewer: Viewer; sending?: boolean; entry?: { texted?: true }; children?: ReactNode }) {
  return (
    <div className="row-head">
      <b>{name}</b>
      {sending ? <span className="row-time">Sending…</span> : <time className="row-time" dateTime={new Date(at).toISOString()}>{whenLabels(at, viewer.now).time}</time>}
      {/* Status, not a control: this post also went out as texts (design exception 73). */}
      {entry?.texted && (
        <span className="row-texted" role="img" aria-label="Texted to the group" title="Texted to the group">
          <Icon name="megaphone" size={12} />
        </span>
      )}
      {children}
    </div>
  );
}

/** The author's quiet "…": shown on hover with a mouse, dim on a touch screen. */
function MoreButton({ onClick, className = "" }: { onClick: () => void; className?: string }) {
  return (
    <button type="button" className={`fp-more ${className}`} aria-label="More for this line" title="More" onClick={onClick}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <circle cx="6" cy="12" r="1.5" fill="currentColor" />
        <circle cx="12" cy="12" r="1.5" fill="currentColor" />
        <circle cx="18" cy="12" r="1.5" fill="currentColor" />
      </svg>
    </button>
  );
}

/** The one question before a line or a reply goes for everyone; note says what stays (an automatic line's thing is not undone). */
function DeleteAsk({ onDelete, onKeep, note }: { onDelete: () => void; onKeep: () => void; note?: string }) {
  return <ConfirmAsk className="fp-ask" question="Delete for everyone?" yes="Delete" note={note} onYes={onDelete} onKeep={onKeep} />;
}

/**
 * One automatic line, in the same shape as a message: the face, the name
 * with the time beside it, and what happened under it ("added a place:
 * Cliffside villa"), with the thing's small picture on the right when it
 * has one. A line about a module is a button that opens it. The reactions
 * row comes under, in the same text column. Its author gets the quiet "…"
 * that asks "Delete for everyone?", and so does an organizer on a line the
 * events check wrote (exception 70); deleting takes the line and its emoji
 * off the Feed and leaves the thing itself (owner, 24 Nov 2026: "only their
 * updates").
 *
 * Inputs: the line's id and entry, the viewer, its thumbnail (or undefined), what a tap
 * does (or undefined), its thread (ThreadProps), the reactions row (it takes the "Reply"
 * control, as on a message), and what deleting does (absent when this member may not).
 * Output: the row.
 * Examples (checked on screen):
 *   KA's stay line → "KA  2 h ago", "added a place: Cliffside villa" under it, the villa's photo; a tap opens Stay
 *   your own "joined", "…" then "Delete" → the line goes on every phone; the trip still has you
 */
export function LineRow({ id, entry, viewer, thumb, onOpen, thread, reactions, onDelete }: { id: string; entry: ActivityEntry; viewer: Viewer; thumb?: string; onOpen?: () => void; thread: ThreadProps; reactions: (after: ReactNode) => ReactNode; onDelete?: () => void }) {
  const [asking, setAsking] = useState(false);
  const block = useRef<HTMLDivElement>(null);
  // Only the delete question folds on a tap outside; a thread stays open until "Hide replies".
  useFoldOutside(asking, block, thread.answering ? id : null, () => setAsking(false));
  const { control, panel } = useThread(viewer, thread);
  const { lead, rest } = lineWords(entry, entry.by ? person(viewer, entry.by).name : "");
  const main = (
    <>
      <span className="row-text">
        <Head name={lead.replace(/:$/, "")} at={entry.at} viewer={viewer} />
        <span className="row-auto">{rest}</span>
      </span>
      {thumb && <span className="th" style={{ backgroundImage: `url("${thumb}")` }} aria-hidden="true" />}
    </>
  );
  const mainClass = `row-main${onDelete ? " with-more" : ""}`;
  return (
    <div className={`row${thread.answering ? " answered" : ""}`} ref={block}>
      <Who viewer={viewer} id={entry.by} />
      <div className="row-body">
        {onOpen ? (
          <button type="button" className={mainClass} onClick={onOpen}>
            {main}
          </button>
        ) : (
          <div className={mainClass}>{main}</div>
        )}
        {onDelete && !asking && <MoreButton className="corner" onClick={() => setAsking(true)} />}
        {asking && onDelete && <DeleteAsk note="Only this line goes." onDelete={onDelete} onKeep={() => setAsking(false)} />}
        {reactions(control)}
        {panel}
      </div>
    </div>
  );
}

interface WrittenProps {
  tripId: string;
  id: string;
  entry: ActivityEntry;
  viewer: Viewer;
  votes: Record<MemberId, number> | undefined;
  /** Its thread: replies, whether it is open, and reply mode. */
  thread: ThreadProps;
  /** True while this device's post waits for the server. */
  sending: boolean;
  /** This device's post with pictures that the server did not take: what "Try again" does (design exception 68). */
  onRetry?: () => void;
  /** Opens the full-screen viewer on one of the line's pictures. */
  onView: (index: number) => void;
  onVote: (index: number) => void;
  /** Opens "Edit poll" for this poll. */
  onEdit: () => void;
  onDelete: () => void;
  /** The reactions row; it takes the "Reply" control on its own line. */
  reactions: (after: ReactNode) => ReactNode;
}

/**
 * A friend's message or poll, as on Discord: the face, the name with the
 * time beside it, and the words under it as plain text (no box, so only
 * the message bar looks like a field). A GIF shows as a rounded picture
 * that keeps its shape while it loads. A poll is a PollBox (Poll.tsx). An Instagram or TikTok video in
 * the words plays in place under them (exception 36). Under it, on the reactions row,
 * "Reply" puts the message bar in reply mode for it; its replies show under
 * it from the start, and "Hide replies" folds them ("3 replies" opens them
 * again). The author and an organizer get a quiet "…" (shown on
 * hover with a mouse, always on a touch screen) that opens "Delete for
 * everyone?".
 *
 * A message's own photos and GIFs (design exception 68) show under its
 * words (Pictures.tsx); a tap opens one full screen. When such a message
 * did not save, it stays in the list on this device only, with "This was
 * not saved." and "Try again"; its "…" then takes it off this device.
 *
 * Inputs: the entry and its id, the viewer, its votes, its thread, whether
 * it is still sending, what "Try again" does on a message that did not
 * save, what a tap on a picture opens, what voting, editing a poll and deleting do, and the reactions row.
 * Output: the block.
 * Examples (checked on the emulator with two profiles):
 *   TO's poll, 4 Yes and 1 No, you voted Yes → "Yes" with a check, its bar at 80 %, "5 of 8 voted · tap to change your vote"
 *   2 replies                                 → both show under the post, "Hide replies" folds them
 *   "Reply" tapped                            → "Replying to TO" over the bar, the post lightly marked
 */
export function Written({ tripId, id, entry, viewer, votes, thread, sending, onRetry, onView, onVote, onEdit, onDelete, reactions }: WrittenProps) {
  const [asking, setAsking] = useState(false);
  const block = useRef<HTMLElement>(null);
  const author = entry.by ? person(viewer, entry.by).name : "";
  const mayDelete = entry.by === viewer.memberId || viewer.isOrganizer;
  const poll = entry.kind === "poll" && entry.options !== undefined;
  // A message that did not save lives on this device only: no thread, no emoji, nothing to vote on.
  const settled = !sending && !onRetry;

  // Only the delete question folds on a tap outside; a thread stays open until "Hide replies".
  useFoldOutside(asking, block, thread.answering ? id : null, () => setAsking(false));

  const { control: replyControl, panel } = useThread(viewer, thread);

  return (
    <article ref={block} className={`row fp${sending ? " sending" : ""}${thread.answering ? " answered" : ""}`} aria-labelledby={`fp-${id}`}>
      <Who viewer={viewer} id={entry.by} />
      <div className="row-body">
        <span id={`fp-${id}`} className="row-label">
          <Head name={author} at={entry.at} viewer={viewer} sending={sending} entry={entry}>
            {mayDelete && !sending && !asking && <MoreButton onClick={() => setAsking(true)} />}
          </Head>
        </span>
        {asking && (onRetry ? <DeleteAsk onDelete={onDelete} onKeep={() => setAsking(false)} note="It was never sent." /> : <DeleteAsk onDelete={onDelete} onKeep={() => setAsking(false)} />)}
        {entry.gif && (
          <img className="fp-gif" src={entry.gif} alt="GIF" width={entry.gifW} height={entry.gifH} style={entry.gifW && entry.gifH ? { aspectRatio: `${entry.gifW} / ${entry.gifH}` } : undefined} loading="lazy" decoding="async" />
        )}
        {entry.text && !poll && <MessageText className="fp-t" text={entry.text} />}
        {entry.media && entry.media.length > 0 && <Pictures tripId={tripId} pictures={entry.media} author={author} sending={sending} onOpen={onView} />}
        {poll && (
          <PollBox tripId={tripId} id={id} entry={entry} votes={votes} viewer={viewer} sending={sending || !settled} onVote={onVote} onEdit={onEdit} />
        )}
        {onRetry && !sending && (
          <p className="fp-failed" role="alert">
            This was not saved.
            <button type="button" onClick={onRetry}>
              Try again
            </button>
          </p>
        )}
        {settled && reactions(replyControl)}
        {settled && panel}
      </div>
    </article>
  );
}

/** One line's thread, as the Feed hands it down: the replies, whether it is open, and reply mode. */
export interface ThreadProps {
  replies: Record<string, ActivityReply> | undefined;
  open: boolean;
  onOpen: (open: boolean) => void;
  /** True while the message bar answers this line. */
  answering: boolean;
  /** Puts the message bar in reply mode for this line (it focuses the field inside the tap). */
  onReply: () => void;
  /** Deletes one reply for everyone; its author and an organizer get the "…" for it. */
  onDeleteReply: (replyId: string) => void;
}

/**
 * The reply thread under any feed line, a friend's message or an automatic
 * update alike: the control for the reactions row, and, while open, the
 * replies in order (words, or a GIF drawn smaller than in the feed, and a
 * video player drawn smaller in the same way). There
 * is no second text box: "Reply" (the control on a line with no replies,
 * or the last item of an open thread) puts the one message bar in reply
 * mode, as on Discord (owner, 25 Nov 2026: "why are we using a different
 * text box to reply?"). A reply's author, or an organizer, gets the quiet
 * "…" on it, then "Delete for everyone?" (owner, 25 Nov 2026: "I can delete
 * replies as well").
 *
 * Inputs: the viewer and the line's thread.
 * Output: { control, panel }; panel is null while folded.
 * Examples (checked on the emulator at 390 px):
 *   no replies        → control "Reply"; a tap → the bar reads "Replying to KA"
 *   KA and RB replied → both replies show, "Reply" last; the control "Hide replies" folds them to both faces and "2 replies"
 *   KA taps "…" on its own reply, then "Delete" → the reply goes; "Keep" leaves it
 */
function useThread(viewer: Viewer, thread: ThreadProps) {
  const { open, onOpen, onReply, onDeleteReply } = thread;
  // The reply whose delete question is open, if any.
  const [asking, setAsking] = useState<string | null>(null);
  const list = Object.entries(thread.replies ?? {}).sort(([, a], [, b]) => a.at - b.at);
  const repliers = [...new Set(list.map(([, reply]) => reply.by))];
  const replyButton = (label: string) => (
    <button type="button" className="reps" onClick={onReply}>
      <Icon name="chat" size={14} />
      {label}
    </button>
  );
  const control =
    list.length > 0 ? (
      <button type="button" className="reps" aria-expanded={open} onClick={() => onOpen(!open)}>
        <span className="avs" aria-hidden="true">
          {repliers.slice(0, 3).map((who) => (
            <Face key={who} person={person(viewer, who)} className={faceClass(viewer, who)} />
          ))}
        </span>
        {open ? "Hide replies" : `${list.length} ${list.length === 1 ? "reply" : "replies"}`}
      </button>
    ) : (
      replyButton("Reply")
    );
  const panel =
    open && list.length > 0 ? (
      <div className="fp-replies">
        {list.map(([replyId, reply]) => (
          <div key={replyId} className="rp">
            <Who viewer={viewer} id={reply.by} />
            <div className="rp-body">
              <Head name={person(viewer, reply.by).name} at={reply.at} viewer={viewer}>
                {(reply.by === viewer.memberId || viewer.isOrganizer) && asking !== replyId && <MoreButton onClick={() => setAsking(replyId)} />}
              </Head>
              {asking === replyId && (
                <DeleteAsk
                  onDelete={() => {
                    setAsking(null);
                    onDeleteReply(replyId);
                  }}
                  onKeep={() => setAsking(null)}
                />
              )}
              {reply.gif && (
                <img className="rp-gif" src={reply.gif} alt="GIF" width={reply.gifW} height={reply.gifH} style={reply.gifW && reply.gifH ? { aspectRatio: `${reply.gifW} / ${reply.gifH}` } : undefined} loading="lazy" decoding="async" />
              )}
              {reply.text && <MessageText className="rp-t" text={reply.text} />}
            </div>
          </div>
        ))}
        {replyButton("Reply")}
      </div>
    ) : null;
  return { control, panel };
}

/**
 * Folds something open (the delete question) when the friend
 * taps or clicks outside it, or presses Escape. A tap inside, including in
 * a panel above the page, keeps it open; so does a tap in the message bar
 * while the bar answers this line.
 * Inputs: whether it is open, the block, the line's id while the bar answers it (else null), and what folding does.
 * Output: nothing.
 * Examples (checked on screen): delete question open, tap the map → it folds; tap a reaction pill on the same post → it stays;
 *   answering this line, tap into the bar → it stays
 */
function useFoldOutside(open: boolean, block: React.RefObject<HTMLElement>, answering: string | null, fold: () => void) {
  const latest = useRef(fold);
  latest.current = fold;
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      // Escape folds it, unless a panel is open above the page: that Escape closes the panel.
      if (event.type === "keydown") {
        if ((event as KeyboardEvent).key === "Escape" && !document.querySelector("dialog[open]")) latest.current();
        return;
      }
      const target = event.target as Node;
      // A panel opened from inside the post (the reply bar's emoji) belongs to it; so does any open dialog above the page.
      if (block.current?.contains(target) || (target instanceof Element && target.closest("dialog[open]"))) return;
      if (answering && target instanceof Element && target.closest(`form[data-answering="${answering}"]`)) return;
      latest.current();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", away);
    };
  }, [open, block, answering]);
}
