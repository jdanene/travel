import { useState } from "react";
import { createPortal } from "react-dom";
import { Face } from "../../../components/Avatars";
import { Icon } from "../../../components/Icon";
import { Sheet } from "../../../components/Sheet";
import { ShareButton } from "../../../components/ShareButton";
import { pollLink } from "../../../lib/share";
import type { ActivityEntry, MemberId } from "../../../types/trip";
import { editPoll } from "../api/activity";
import { checkPoll, MAX_OPTION, MAX_TEXT, pollHeadline, tally, type PollProblems } from "../lib/lines";
import { tidyMarks } from "../../../lib/marks";
import { pickedEmotes, plainEmotes, withEmoteTokens } from "../lib/reactions";
import type { Viewer } from "./Entries";
import { QuestionText } from "./Glyph";
import { MarksField } from "../../../components/MarksField";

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
  /** Opens "Edit poll" for this poll. The page holds the sheet (EditPoll), so it outlives this box. */
  onEdit: () => void;
}

/**
 * A poll: its question, its options and how many voted. The Feed and the
 * poll's own page draw it the same way. For a member each option is a
 * button with a bar for its share, the voters' faces and the count; a tap
 * votes or changes the vote. At its foot sit the commands on this poll:
 * "Share" hands out its page's link, and "Edit" changes its words, for any
 * member (owner, 1 Dec 2026; "allow anyone to change the poll", 3 Dec
 * 2026). The count line names who changed the words last, as the line
 * above it names who asked. A visitor who has not joined cannot vote, so
 * the options are plain lines that do not look like buttons, with no faces,
 * names or counts, and the foot says what to do.
 *
 * Inputs: the trip, the poll's id, entry and votes, the viewer or null, whether it is
 * still sending, and what voting and Edit do.
 * Output: the box.
 * Examples (checked on the emulator at 390 px and 1650 px):
 *   4 Yes and 1 No, you voted Yes → "Yes" with a check, its bar at 80 %, "5 of 8 voted · tap to change your vote"
 *   any poll, for a member        → "Edit" and "Share" at its foot
 *   KA changed RB's words         → "… · edited by KA" on the count line
 *   edited before 3 Dec 2026      → "… · edited"
 *   a visitor                     → the question, both options as plain lines, "Join the trip to vote"
 */
export function PollBox({ tripId, id, entry, votes, viewer, sending = false, onVote, onEdit }: PollBoxProps) {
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
          {entry.edited !== undefined && (entry.editedBy ? ` · edited by ${named(entry.editedBy).name}` : " · edited")}
        </p>
        {!sending && (
          <div className="po-acts">
            <button type="button" className="po-act" aria-haspopup="dialog" onClick={onEdit}>
              <Icon name="edit" size={18} />
              Edit
            </button>
            <ShareButton url={pollLink(window.location.origin, tripId, id)} text={pollHeadline(question)} className="po-act" />
          </div>
        )}
      </div>
    </div>
  );
}

interface EditPollProps {
  tripId: string;
  id: string;
  /** This device's member, saved as the editor. */
  memberId: MemberId;
  /** The poll when the sheet opened: its words fill the fields, and its revision is the one a save moves on from. */
  opened: ActivityEntry;
  /** The poll now, as the trip listener has it; undefined once it is deleted. */
  now: ActivityEntry | undefined;
  votes: Record<MemberId, number> | undefined;
  onClose: () => void;
}

/**
 * "Edit poll", in the shared sheet: the question with its formatting
 * (MarksField) and each option's words, filled in from the poll as the
 * sheet opened it. Any member may save. Options are not added or removed,
 * so every vote stays on its option; once somebody voted, the sheet says
 * so. A missing word is named under its field; a save that fails keeps
 * what was typed. The page that lists the poll holds this sheet, not the
 * poll's box, so the sheet stays open with the typed words when the poll
 * changes or is deleted under it (plan, case 36).
 *
 * Two members may edit at once. The save carries the revision the sheet
 * opened at, so when someone else saved in between, the rules refuse it,
 * and the sheet says why instead of the plain failure.
 *
 * Inputs: the trip, the poll's id, this device's member, the poll as the
 * sheet opened it, the poll now (undefined once deleted), its votes, and
 * what closing does.
 * Output: the open sheet, outside the Feed's card. It closes after a good save.
 * Examples (checked on the emulator with two profiles at 390 px and 1650 px):
 *   KA turns RB's "Hotel" into "Hostel", Save → the new word on every phone, its votes kept, "· edited by KA" on the count line
 *   an empty question, Save                → "Write a question." under it; nothing is saved
 *   MB saved first from the same words     → "Someone changed this poll while you were editing. Close, then tap Edit again.", KA's words kept
 *   the poll deleted while open, Save      → "That did not save. Try again.", the words kept
 *   no connection, Save                    → "Saving…" with the words kept; when the connection is back it saves and closes
 */
export function EditPoll({ tripId, id, memberId, opened, now, votes, onClose }: EditPollProps) {
  const [text, setText] = useState(() => plainEmotes(opened.text ?? ""));
  const [options, setOptions] = useState(opened.options ?? []);
  const [problems, setProblems] = useState<PollProblems>({ options: [] });
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const voted = tally(opened.options ?? [], votes).voted;
  // Someone saved after the sheet opened: the poll's revision moved on. Read after a refusal, when this device's own write is undone.
  const overtaken = now !== undefined && (now.rev ?? 0) !== (opened.rev ?? 0);

  const save = async () => {
    // An emote reads ":name:" in the field, as in the message bar; the stored question gets its picture back.
    const words = { text: tidyMarks(withEmoteTokens(text, pickedEmotes(opened.text ?? ""))), options: options.map((option) => option.trim()) };
    const found = checkPoll(words);
    setProblems(found);
    setFailed(false);
    if (found.text || found.options.some(Boolean)) return;
    setSaving(true);
    const result = await editPoll(tripId, id, memberId, opened, words);
    setSaving(false);
    if (result.ok) onClose();
    else setFailed(true);
  };

  // Outside the Feed's card, so the sheet keeps its own light look and not the card's dark colours.
  return createPortal(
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
          <MarksField label="Question" maxLength={MAX_TEXT} value={text} onChange={setText} invalid={!!problems.text} onSubmit={() => !saving && void save()} />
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
            {overtaken ? "Someone changed this poll while you were editing. Close, then tap Edit again." : "That did not save. Try again."}
          </p>
        )}
        <button type="submit" className="btn">
          {saving ? "Saving…" : "Save"}
        </button>
      </form>
    </Sheet>,
    document.body,
  );
}
