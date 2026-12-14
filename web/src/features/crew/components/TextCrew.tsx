import { useState, type FormEvent } from "react";
import { Notice } from "../../../components/Notice";
import { Sheet } from "../../../components/Sheet";
import { TextConfirm, TextResults } from "../../../components/TextSend";
import { MAX_MESSAGE, MAX_RECIPIENTS, readPhones, sendProblem, smsText, textCrew, type Audience, type SendOutcome, type TextResult } from "../../../lib/texts";
import type { Member, MemberId } from "../../../types/trip";
import { AUDIENCES, recipients } from "../lib/texts";
import "./TextCrew.css";

interface TextCrewProps {
  tripId: string;
  /** info.name, the start of every text. */
  tripName: string;
  /** The organizer's member name, which the sender puts before the message; absent when they have not joined. */
  from?: string;
  members: Record<MemberId, Member>;
}

type Step =
  | { name: "compose" }
  | { name: "confirm"; ids: MemberId[]; retry: boolean }
  | { name: "sending"; ids: MemberId[] }
  | { name: "results"; results: TextResult[]; textsToday: number };

/**
 * "Text the crew": the organizer's text link at the foot of the trip page,
 * beside "Invite". Its sheet takes a message (300 characters at most,
 * with a counter), who gets it (Everyone with a number, I'm in, Maybe),
 * shows the text as a friend will read it and how many people it reaches,
 * and sends only after a confirm step that states the count and the most
 * it can cost. Then it lists each person: Sent, Not sent with AWS's reason,
 * or Not confirmed. "Send again to failed" re-sends to the "Not sent" ones,
 * by hand only: a send is paid, so nothing retries by itself.
 *
 * Friends never see it: the page renders it for an organizer only, and the
 * sender (services/travel-texts) checks again that the caller is one.
 *
 * Inputs: the trip, its name, and the crew's member records.
 * Output: the link, and the sheet while it is open. With no answer from
 * the sender, the sheet says texts may have gone and leaves sending again
 * to the organizer.
 * Examples (checked on the emulator at 375 px and 1650 px, sending against the deployed sender):
 *   3 numbers, 2 of them "I'm in", chip "I'm in"  → "Goes to 2 people."; Send → "Text 2 people? At most $0.30 …"
 *   no numbers saved                              → "Nobody in this group has a number yet."; Send disabled
 *   a refused number                              → "Not sent · Replied STOP"; "Send again to failed (1)"
 */
export function TextCrew({ tripId, tripName, from, members }: TextCrewProps) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState<Audience>("all");
  const [phones, setPhones] = useState<Record<MemberId, unknown> | null | "failed">(null);
  const [step, setStep] = useState<Step>({ name: "compose" });
  const [problem, setProblem] = useState<{ text: string; detail?: string } | null>(null);

  const start = () => {
    setStep({ name: "compose" });
    setProblem(null);
    setPhones(null);
    setOpen(true);
    void readPhones(tripId).then((result) => setPhones(result.ok ? (result.value ?? {}) : "failed"));
  };

  const ids = phones && phones !== "failed" ? recipients(audience, phones, members) : [];
  const nameOf = (id: MemberId) => members[id]?.name ?? id;

  const review = (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);
    if (message.trim() && ids.length > 0 && ids.length <= MAX_RECIPIENTS) setStep({ name: "confirm", ids, retry: false });
  };

  const send = async (targets: MemberId[], retry: boolean) => {
    setStep({ name: "sending", ids: targets });
    const outcome: SendOutcome = await textCrew(tripId, message.trim(), retry ? "all" : audience, retry ? targets : undefined);
    if (outcome.ok) return setStep({ name: "results", results: outcome.results, textsToday: outcome.textsToday });
    setStep({ name: "compose" });
    setProblem(sendProblem(outcome));
  };

  return (
    <>
      <button type="button" className="organizer-link" onClick={start}>
        Text the crew
      </button>
      <Sheet open={open} title="Text the crew" onClose={() => setOpen(false)}>
        {step.name === "compose" && (
          <form className="text-crew" onSubmit={review} noValidate>
            <label className="field">
              <small>Message</small>
              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                maxLength={MAX_MESSAGE}
                rows={3}
                aria-describedby="text-count"
                enterKeyHint="enter"
              />
            </label>
            <p id="text-count" className="cap text-count" aria-live="polite">
              {message.length}/{MAX_MESSAGE}
            </p>
            <p className="sect" id="text-who">
              Who gets it
            </p>
            <div className="pills" role="group" aria-labelledby="text-who">
              {AUDIENCES.map((choice) => (
                <button
                  key={choice.audience}
                  type="button"
                  className="pill"
                  aria-pressed={audience === choice.audience}
                  onClick={() => setAudience(choice.audience)}
                >
                  {choice.label}
                </button>
              ))}
            </div>
            <p className="sect">Preview</p>
            <p className="text-bubble">{smsText(tripName, message, tripId, from)}</p>
            <p className="text-reach" aria-live="polite">
              {reachLine(phones, ids.length)}
            </p>
            {problem && <Notice detail={problem.detail}>{problem.text}</Notice>}
            <button type="submit" className="btn" disabled={!message.trim() || ids.length === 0 || ids.length > MAX_RECIPIENTS}>
              Send
            </button>
          </form>
        )}

        {(step.name === "confirm" || step.name === "sending") && (
          <TextConfirm
            count={step.ids.length}
            names={step.ids.map(nameOf).join(", ")}
            sending={step.name === "sending"}
            sendLabel={`Send ${step.ids.length} ${step.ids.length === 1 ? "text" : "texts"}`}
            onSend={() => step.name === "confirm" && void send(step.ids, step.retry)}
            onBack={() => setStep({ name: "compose" })}
          />
        )}

        {step.name === "results" && (
          <Results
            step={step}
            nameOf={nameOf}
            onRetry={(failed) => setStep({ name: "confirm", ids: failed, retry: true })}
            onDone={() => {
              setMessage("");
              setOpen(false);
            }}
          />
        )}
      </Sheet>
    </>
  );
}

/** The line under the preview: how many the text reaches, or why it cannot go. */
function reachLine(phones: Record<MemberId, unknown> | null | "failed", count: number): string {
  if (phones === null) return "Counting numbers…";
  if (phones === "failed") return "Could not read the crew's numbers. Close the sheet and open it again.";
  if (count === 0) return "Nobody in this group has a number yet.";
  if (count > MAX_RECIPIENTS) return `Goes to ${count} people. At most ${MAX_RECIPIENTS} per text: pick a smaller group.`;
  return `Goes to ${count} ${count === 1 ? "person" : "people"}.`;
}

/**
 * The results of one send (components/TextSend.tsx), then "Send again to
 * failed" when AWS refused any, and Done. A "Not confirmed" text is left
 * out of the re-send: it may have gone.
 *
 * Inputs: the results step, a name lookup, and what the two buttons do.
 * Output: the results view.
 * Examples (checked on the emulator): 2 sent, 1 refused → "2 sent · 1 not sent", and "Send again to failed (1)"
 */
function Results({
  step,
  nameOf,
  onRetry,
  onDone,
}: {
  step: Extract<Step, { name: "results" }>;
  nameOf: (id: MemberId) => string;
  onRetry: (failed: MemberId[]) => void;
  onDone: () => void;
}) {
  const failed = step.results.filter((r) => r.status === "refused").map((r) => r.memberId);
  return (
    <TextResults results={step.results} textsToday={step.textsToday} nameOf={nameOf}>
      {failed.length > 0 && (
        <button type="button" className="btn" onClick={() => onRetry(failed)}>
          Send again to failed ({failed.length})
        </button>
      )}
      <button type="button" className={failed.length > 0 ? "btn sec" : "btn"} onClick={onDone}>
        Done
      </button>
    </TextResults>
  );
}
