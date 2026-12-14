import { useRef, useState, type FormEvent } from "react";
import { Icon } from "../../../components/Icon";
import { Notice } from "../../../components/Notice";
import { Sheet } from "../../../components/Sheet";
import { buzz } from "../../../lib/buzz";
import type { Member, MemberId } from "../../../types/trip";
import { readPhones } from "../api/phone";
import { textCrew, type SendOutcome, type TextResult } from "../api/texts";
import { MAX_MESSAGE, MAX_RECIPIENTS, recipients, refusalWords, smsText, WHO, worstCost, type Who } from "../lib/texts";
import { useDictation } from "../lib/useDictation";
import "./TextCrew.css";

interface TextCrewProps {
  tripId: string;
  /** info.name, the start of every text. */
  tripName: string;
  members: Record<MemberId, Member>;
}

type Step =
  | { name: "compose" }
  /** exact: send to exactly these ids ("Choose people", "Send again to failed"), not to the audience the sender works out. */
  | { name: "confirm"; ids: MemberId[]; exact: boolean }
  | { name: "sending"; ids: MemberId[] }
  | { name: "results"; results: TextResult[]; textsToday: number };

/** The sender's reasons for sending nothing, in the sheet's words. */
const REFUSED: Record<string, string> = {
  daily_cap: "This trip has sent its 5 texts for today. Try again tomorrow.",
  too_many: `At most ${MAX_RECIPIENTS} people per text.`,
  not_organizer: "Only an organizer can text the crew.",
  bad_token: "Your sign-in has expired. Reload the page and try again.",
  no_recipients: "Nobody in this group has a number.",
  db_failed: "The sender could not read the trip. Nothing was sent.",
  bad_request: "The sender could not read the message. Nothing was sent.",
  no_connection: "No connection. Nothing was sent.",
  not_set_up: "Texting is not set up yet. Nothing was sent.",
  signed_out: "This device is not signed in. Reload the page.",
  busy: "Another text is sending. Nothing was sent; try again in a minute.",
};

/**
 * "Text the crew": the organizer's text link at the foot of the trip page,
 * beside "Invite". Its sheet takes a message (300 characters at most,
 * with a counter), typed or spoken with the microphone button where the
 * browser can turn speech into text, who gets it (Everyone with a number,
 * I'm in, Maybe, or Choose people: the crew with a number, ticked by name;
 * design exception 73), shows the text as a friend will read it and how
 * many people it reaches,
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
 *   "Choose people", 1 name ticked                → "Goes to 1 person."; Send → "Text 1 person?" (checked at 390 px and 1650 px, not sent)
 */
export function TextCrew({ tripId, tripName, members }: TextCrewProps) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [who, setWho] = useState<Who>("all");
  const [chosen, setChosen] = useState<MemberId[]>([]);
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

  const numbers = phones && phones !== "failed" ? phones : null;
  const ids = numbers ? recipients(who, numbers, members, chosen) : [];
  // "Choose people" lists only the crew with a number and a member record: a number without one has no name to show.
  const pickable = numbers ? recipients("all", numbers, members).filter((id) => members[id]) : [];
  const noNumber = numbers ? Object.keys(members).filter((id) => !(id in numbers)).length : 0;
  const nameOf = (id: MemberId) => members[id]?.name ?? id;
  const tick = (id: MemberId, on: boolean) => setChosen((now) => (on ? [...now.filter((c) => c !== id), id] : now.filter((c) => c !== id)));

  const review = (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);
    if (message.trim() && ids.length > 0 && ids.length <= MAX_RECIPIENTS) setStep({ name: "confirm", ids, exact: who === "chosen" });
  };

  const send = async (targets: MemberId[], exact: boolean) => {
    setStep({ name: "sending", ids: targets });
    // The sender knows "all", "in" and "maybe"; a list of ids goes as "all" narrowed to them.
    const outcome: SendOutcome = await textCrew(tripId, message.trim(), exact || who === "chosen" ? "all" : who, exact ? targets : undefined);
    if (outcome.ok) return setStep({ name: "results", results: outcome.results, textsToday: outcome.textsToday });
    setStep({ name: "compose" });
    if (outcome.kind === "unknown") {
      setProblem({ text: "No answer from the sender. Some texts may have gone out: ask the crew before you send again.", detail: outcome.reason });
    } else {
      setProblem({ text: REFUSED[outcome.reason] ?? "Nothing was sent.", detail: REFUSED[outcome.reason] ? undefined : outcome.reason });
    }
  };

  return (
    <>
      <button type="button" className="organizer-link" onClick={start}>
        Text the crew
      </button>
      <Sheet open={open} title="Text the crew" onClose={() => setOpen(false)}>
        {step.name === "compose" && (
          <form className="text-crew" onSubmit={review} noValidate>
            <MessageField message={message} onChange={setMessage} />
            <p className="sect" id="text-who">
              Who gets it
            </p>
            <div className="pills" role="group" aria-labelledby="text-who">
              {WHO.map((choice) => (
                <button key={choice.who} type="button" className="pill" aria-pressed={who === choice.who} onClick={() => setWho(choice.who)}>
                  {choice.label}
                </button>
              ))}
            </div>
            {who === "chosen" && pickable.length > 0 && (
              <ul className="text-pick" aria-labelledby="text-who">
                {pickable.map((id) => (
                  <li key={id}>
                    <label>
                      <input type="checkbox" checked={chosen.includes(id)} onChange={(event) => tick(id, event.target.checked)} />
                      <span>{nameOf(id)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {who === "chosen" && pickable.length > 0 && noNumber > 0 && (
              <p className="cap text-pick-none">
                {noNumber} in the crew {noNumber === 1 ? "has" : "have"} no number.
              </p>
            )}
            <p className="sect">Preview</p>
            <p className="text-bubble">{smsText(tripName, message, tripId)}</p>
            <p className="text-reach" aria-live="polite">
              {reachLine(phones, ids.length, who === "chosen")}
            </p>
            {problem && <Notice detail={problem.detail}>{problem.text}</Notice>}
            <button type="submit" className="btn" disabled={!message.trim() || ids.length === 0 || ids.length > MAX_RECIPIENTS}>
              Send
            </button>
          </form>
        )}

        {(step.name === "confirm" || step.name === "sending") && (
          <div className="text-crew text-confirm">
            <p className="text-confirm-big">
              Text {step.ids.length} {step.ids.length === 1 ? "person" : "people"}?
            </p>
            <p className="sub">
              At most {worstCost(step.ids.length)}: AWS refuses any text that costs more than $0.15. A sent text can't be taken back.
            </p>
            <p className="cap text-names">{step.ids.map(nameOf).join(", ")}</p>
            <button
              type="button"
              className="btn"
              disabled={step.name === "sending"}
              aria-busy={step.name === "sending"}
              onClick={() => step.name === "confirm" && void send(step.ids, step.exact)}
            >
              {step.name === "sending" ? "Sending…" : `Send ${step.ids.length} ${step.ids.length === 1 ? "text" : "texts"}`}
            </button>
            {step.name === "confirm" && (
              <button type="button" className="btn sec" onClick={() => setStep({ name: "compose" })}>
                Back
              </button>
            )}
          </div>
        )}

        {step.name === "results" && (
          <Results
            step={step}
            nameOf={nameOf}
            onRetry={(failed) => setStep({ name: "confirm", ids: failed, exact: true })}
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

/** The line under the preview: how many the text reaches, or why it cannot go. choosing: "Choose people" is on. */
function reachLine(phones: Record<MemberId, unknown> | null | "failed", count: number, choosing: boolean): string {
  if (phones === null) return "Counting numbers…";
  if (phones === "failed") return "Could not read the crew's numbers. Close the sheet and open it again.";
  if (count === 0) return choosing && Object.keys(phones).length > 0 ? "Tick one or more people." : "Nobody in this group has a number yet.";
  if (count > MAX_RECIPIENTS) return `Goes to ${count} people. At most ${MAX_RECIPIENTS} per text: pick a smaller group.`;
  return `Goes to ${count} ${count === 1 ? "person" : "people"}.`;
}

/** What went wrong with speaking the message, in the sheet's words. "No speech heard" just stops, with no words. */
const DICTATION_PROBLEM = {
  blocked: "Microphone is off for this site. Allow it in your browser's settings, or type the message.",
  failed: "Speech didn't work. Type the message instead.",
};

/**
 * The message box: the field, its microphone button and the counter. The
 * button shows only where the browser can turn speech into text (not in
 * Firefox). A tap asks for the microphone the first time and listens; the
 * words appear in the field as they are heard and stay editable. While
 * listening the button reads "Stop" with a square, and "Listening…" shows
 * beside it. Typing, leaving the compose step (Send, close) or reaching
 * 300 characters stops listening and keeps what the field shows.
 *
 * Inputs: the message and what a change does (the sheet's setMessage).
 * Output: the field, the line that says why speech failed, and the counter.
 * Examples (checked in Chrome on the emulator with SpeechRecognition stubbed):
 *   tap the microphone, "meet at the villa" heard → the field reads "meet at the villa", the button "Stop"
 *   permission refused                           → "Microphone is off for this site. …" under the field
 */
function MessageField({ message, onChange }: { message: string; onChange: (text: string) => void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const dictation = useDictation(box, onChange);
  return (
    <>
      <div className="field text-message">
        <label>
          <small>Message</small>
          <textarea
            ref={box}
            value={message}
            onChange={(event) => {
              dictation.stop();
              onChange(event.target.value);
            }}
            maxLength={MAX_MESSAGE}
            rows={3}
            aria-describedby="text-count"
            enterKeyHint="enter"
          />
        </label>
        {dictation.supported && (
          <div className="text-mic-row">
            <span className="cap text-listening" aria-live="polite">
              {dictation.listening && "Listening…"}
            </span>
            <button
              type="button"
              className={dictation.listening ? "pill pill-main text-mic" : "ib text-mic"}
              aria-label={dictation.listening ? undefined : "Speak the message"}
              onClick={() => {
                buzz();
                dictation.toggle();
              }}
            >
              <Icon name={dictation.listening ? "stop" : "mic"} size={20} />
              {dictation.listening && "Stop"}
            </button>
          </div>
        )}
      </div>
      {dictation.problem && (
        <p className="field-error text-mic-problem" role="alert">
          {DICTATION_PROBLEM[dictation.problem]}
        </p>
      )}
      <p id="text-count" className="cap text-count" aria-live="polite">
        {message.length}/{MAX_MESSAGE}
      </p>
    </>
  );
}

/**
 * The results of one send: a summary line, one row per person, the
 * trip's texts so far today, and "Send again to failed" when AWS refused
 * any. A "Not confirmed" text is left out of the re-send: it may have gone.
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
  const sent = step.results.filter((r) => r.status === "sent").length;
  const unknown = step.results.length - sent - failed.length;
  return (
    <div className="text-crew">
      <p className="text-confirm-big" role="status">
        {sent} sent{failed.length > 0 && ` · ${failed.length} not sent`}
        {unknown > 0 && ` · ${unknown} not confirmed`}
      </p>
      <ul className="text-results">
        {step.results.map((r) => (
          <li key={r.memberId}>
            <b>{nameOf(r.memberId)}</b>
            <span className={`text-status ${r.status}`}>
              {r.status === "sent" ? "Sent" : r.status === "refused" ? `Not sent · ${refusalWords(r.reason)}` : "Not confirmed · it may have gone"}
            </span>
          </li>
        ))}
      </ul>
      <p className="cap">{step.textsToday} of 5 texts sent today</p>
      {failed.length > 0 && (
        <button type="button" className="btn" onClick={() => onRetry(failed)}>
          Send again to failed ({failed.length})
        </button>
      )}
      <button type="button" className={failed.length > 0 ? "btn sec" : "btn"} onClick={onDone}>
        Done
      </button>
    </div>
  );
}
