import { useState } from "react";
import { createPortal } from "react-dom";
import { Face } from "../../../components/Avatars";
import { Icon } from "../../../components/Icon";
import { Sheet } from "../../../components/Sheet";
import { ShareButton } from "../../../components/ShareButton";
import type { WriteResult } from "../../../lib/db";
import { pollLink } from "../../../lib/share";
import type { ActivityEntry, MemberId } from "../../../types/trip";
import { checkPoll, MAX_OPTION, pollHeadline, tally, type Draft, type PollProblems } from "../lib/lines";
import { tidyQuestion } from "../lib/marks";
import { pickedEmotes, plainEmotes, withEmoteTokens } from "../lib/reactions";
import type { Viewer } from "./Entries";
import { QuestionText } from "./Glyph";
import { QuestionField } from "./QuestionField";

interface PollBoxProps {
  tripId: string;
  id: string;
  entry: ActivityEntry;
  votes: Record<MemberId, number> | undefined;
  /** Who is looking; null for a visitor who has not joined, who reads the question and its options only. */
  viewer: Viewer | null;
  /** True while this device's poll waits for the server: no link to it works yet. */
  sending?: boolean;
  onVote: (index: number) => void;
  /** Saves new words. */
  onEdit: (words: Required<Draft>) => Promise<WriteResult>;
}

/**
 * A poll: its question, its options and how many voted. The Feed and the
 * poll's own page draw it the same way. For a member each option is a
 * button with a bar for its share, the voters' faces and the count; a tap
 * votes or changes the vote. At its foot sit the commands on this poll:
 * "Share" hands out its page's link, and its author also gets "Edit"
 * (owner, 1 Dec 2026). A visitor who has not joined cannot vote, so the
 * options are plain lines that do not look like buttons, with no faces or
 * counts, and the foot says what to do.
 *
 * Inputs: the trip, the poll's id, entry and votes, the viewer or null, whether it is
 * still sending, and what voting and editing do.
 * Output: the box.
 * Examples (checked on the emulator at 390 px and 1650 px):
 *   4 Yes and 1 No, you voted Yes → "Yes" with a check, its bar at 80 %, "5 of 8 voted · tap to change your vote"
 *   your own poll                 → "Edit" and "Share" at its foot; a friend's has "Share" alone
 *   edited once                   → "… · edited" on the count line
 *   a visitor                     → the question, both options as plain lines, "Join the trip to vote"
 */
export function PollBox({ tripId, id, entry, votes, viewer, sending = false, onVote, onEdit }: PollBoxProps) {
  const [editing, setEditing] = useState(false);
  const question = entry.text ?? "";
  const poll = tally(entry.options ?? [], votes);

  if (!viewer)
    return (
      <div className="fp-poll">
        <QuestionText className="fp-q" text={question} />
        <ul className="po-plain">
          {poll.options.map((option, index) => (
            <li key={index}>{option.label}</li>
          ))}
        </ul>
        <p className="pm">Join the trip to vote</p>
      </div>
    );

  const mine = votes?.[viewer.memberId];
  const named = (member: MemberId) => ({ id: member, name: viewer.names[member] ?? member });
  return (
    <div className="fp-poll">
      <QuestionText className="fp-q" text={question} />
      {poll.options.map((option, index) => (
        <button key={index} type="button" className={`po${mine === index ? " mine" : ""}`} aria-pressed={mine === index} onClick={() => mine !== index && onVote(index)}>
          <span className="bar" style={{ transform: `scaleX(${option.share})` }} />
          <span className="lb">
            {mine === index && <Icon name="check" size={16} />}
            {option.label}
          </span>
          <span className="avs" aria-label={option.voters.map((voter) => named(voter).name).join(", ")}>
            {option.voters.slice(0, 5).map((voter) => (
              <Face key={voter} person={named(voter)} className={voter === viewer.memberId ? "you" : ""} />
            ))}
          </span>
          <b>{option.voters.length}</b>
        </button>
      ))}
      <div className="po-foot">
        <p className="pm">
          {poll.voted} of {Math.max(viewer.crewSize, poll.voted)} voted · {mine === undefined ? "tap to vote" : "tap to change your vote"}
          {entry.edited !== undefined && " · edited"}
        </p>
        {!sending && (
          <div className="po-acts">
            {entry.by === viewer.memberId && (
              <button type="button" className="po-act" aria-haspopup="dialog" onClick={() => setEditing(true)}>
                <Icon name="edit" size={18} />
                Edit
              </button>
            )}
            <ShareButton url={pollLink(window.location.origin, tripId, id)} text={pollHeadline(question)} className="po-act" />
          </div>
        )}
      </div>
      {/* Outside the Feed's card, so the sheet keeps its own light look and not the card's dark colours. */}
      {editing && createPortal(<EditPoll entry={entry} voted={poll.voted} onClose={() => setEditing(false)} onSave={onEdit} />, document.body)}
    </div>
  );
}

/**
 * "Edit poll", in the shared sheet: the question with its formatting
 * (QuestionField) and each option's words, filled in. Options are not
 * added or removed, so every vote stays on its option; once somebody voted, the sheet says so. A missing word is named
 * under its field; a save that fails keeps what was typed.
 *
 * Inputs: the poll, how many voted, what closing and saving do.
 * Output: the open sheet. It closes after a good save.
 * Examples (checked on the emulator):
 *   "Hotel" → "Hostel", Save → the new word on every phone, its votes kept, "· edited" on the count line
 *   an empty question, Save  → "Write a question." under it; nothing is saved
 *   offline or refused       → "That did not save. Try again." with the words kept
 */
function EditPoll({ entry, voted, onClose, onSave }: { entry: ActivityEntry; voted: number; onClose: () => void; onSave: (words: Required<Draft>) => Promise<WriteResult> }) {
  const [text, setText] = useState(() => plainEmotes(entry.text ?? ""));
  const [options, setOptions] = useState(entry.options ?? []);
  const [problems, setProblems] = useState<PollProblems>({ options: [] });
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const save = async () => {
    // An emote reads ":name:" in the field, as in the message bar; the stored question gets its picture back.
    const words = { text: tidyQuestion(withEmoteTokens(text, pickedEmotes(entry.text ?? ""))), options: options.map((option) => option.trim()) };
    const found = checkPoll(words);
    setProblems(found);
    setFailed(false);
    if (found.text || found.options.some(Boolean)) return;
    setSaving(true);
    const result = await onSave(words);
    setSaving(false);
    if (result.ok) onClose();
    else setFailed(true);
  };

  return (
    <Sheet open title="Edit poll" onClose={onClose}>
      <form
        className="poll-edit"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!saving) void save();
        }}
      >
        <div className="field">
          <small>Question</small>
          <QuestionField label="Question" value={text} onChange={setText} invalid={!!problems.text} onSubmit={() => !saving && void save()} />
        </div>
        {problems.text && (
          <p className="field-error" role="alert">
            {problems.text}
          </p>
        )}
        {options.map((option, index) => (
          <div key={index}>
            <label className="field">
              <small>Option {index + 1}</small>
              <input value={option} maxLength={MAX_OPTION} onChange={(event) => setOptions((old) => old.map((was, at) => (at === index ? event.target.value : was)))} aria-invalid={!!problems.options[index]} />
            </label>
            {problems.options[index] && (
              <p className="field-error" role="alert">
                {problems.options[index]}
              </p>
            )}
          </div>
        ))}
        {voted > 0 && <p className="cap">Votes stay on their option.</p>}
        {failed && (
          <p className="field-error" role="alert">
            That did not save. Try again.
          </p>
        )}
        <button type="submit" className="btn">
          {saving ? "Saving…" : "Save"}
        </button>
      </form>
    </Sheet>
  );
}
