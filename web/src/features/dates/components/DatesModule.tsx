import { useEffect, useRef, useState } from "react";
import { Avatars } from "../../../components/Avatars";
import { Icon } from "../../../components/Icon";
import { Notice } from "../../../components/Notice";
import type { WriteResult } from "../../../lib/db";
import { weekdayRange, stayLength } from "../../../lib/format";
import { initials } from "../../../lib/initials";
import type { Answer, Dates, Member, MemberId, TripInfo } from "../../../types/trip";
import { dateOptionId } from "../../../lib/ids";
import { addOption, confirmDates, removeOption, saveAnswer, undoDates } from "../api/dates";
import { confirmedOption, mostYes, notAnswered, summary } from "../lib/dates";
import { AddDatesSheet } from "./AddDatesSheet";
import "./DatesModule.css";

const CHOICES: Array<{ answer: Answer; label: string }> = [
  { answer: "yes", label: "Yes" },
  { answer: "maybe", label: "Maybe" },
  { answer: "no", label: "No" },
];

interface DatesModuleProps {
  tripId: string;
  info: TripInfo | undefined;
  dates: Dates | undefined;
  expected: Record<MemberId, string>;
  members: Record<MemberId, Member>;
  memberId: MemberId;
  isOrganizer: boolean;
  /** Closes the module: "Keep <dates>", or a new confirm while the organizer changes the dates. */
  onClose: () => void;
}

/**
 * The Dates module, open in place (frame 12/3, content 20/2 and 20/3).
 * While the crew votes it is "Potential dates": a friend answers each
 * option in one tap and sees the counts move, and adds their own range
 * with "Add dates"; it shows for everyone at once, sorted by its first
 * day, with "added by" on it. The organizer also sees who said yes, who
 * has not answered, and confirms one option.
 *
 * Once confirmed the dates show in the flyer, under the trip's title, and
 * the module has no button (exception 61). It opens only from the
 * organizer's "Change the dates": the options again, on that phone only,
 * with their votes, the confirmed one tagged "Confirmed", and "Keep
 * <dates>" on top to close it. Confirming another option there puts it in
 * place of the confirm for everyone at once; "Open the vote again" takes
 * the confirm away, so the crew votes again. A new confirm, from this
 * phone or another organizer's, closes the module; so does a confirm that
 * lands while a friend has it open.
 *
 * Inputs: the trip id and info, the dates branch, the crew as plain data,
 * this device's member, whether it is an organizer, and how to close it.
 * Output: the module's content. No options: "No dates to vote on yet." and
 * "Add dates". The adder, or an organizer, sees "Remove" on an option while
 * nobody else has voted on it and it is not the confirmed one.
 * Examples (checked on the emulator at 375 px and 1650 px against 20/2 and 20/3, in the frame of 12/3):
 *   a friend      → option cards, "Most yes" on the lead, Yes / Maybe / No, "Add dates", "Not answered yet: LC"
 *   KA adds 18–24 Feb → a card "Thu 18 – Wed 24 Feb", "… · added by KA", KA's Yes, on every phone
 *   an organizer  → "Organizer view. 3 have not answered: RJ, LC, SN", who said yes, "Confirm these dates"
 *   confirmed, organizer, "Change the dates" → the options with their votes, "Keep Fri 19 Feb – Sun 7 Mar"
 *   a friend has it open and the organizer confirms → it closes; the dates show under the title
 *   the confirmed option removed → the options again, as before the confirm
 */
export function DatesModule({ tripId, info, dates, expected, members, memberId, isOrganizer, onClose }: DatesModuleProps) {
  const [failure, setFailure] = useState<WriteResult | null>(null);
  const [adding, setAdding] = useState(false);
  const report = (result: WriteResult) => setFailure(result.ok ? null : result);

  const options = dates?.options ?? {};
  const answers = dates?.answers ?? {};
  const ids = Object.keys(options).sort((a, b) => options[a].from.localeCompare(options[b].from) || options[a].to.localeCompare(options[b].to));
  const confirmedId = confirmedOption(dates);
  const standing = confirmedId === null ? null : dates!.confirmed!;
  const changing = standing !== null;
  // The confirm the module opened on: any newer one, from this phone or another, closes it, and so does any confirm
  // for a friend. "Open the vote again" takes the confirm away and keeps it open, now a vote for everyone.
  const openedOn = useRef(standing?.at ?? null);
  // onClose is left out of the list: it is the home page's toggle, new on every render.
  useEffect(() => {
    if (standing !== null && (!isOrganizer || standing.at !== openedOn.current)) onClose();
  }, [standing?.at, isOrganizer]);
  const lead = confirmedId ?? mostYes(options, answers);
  const missing = notAnswered(expected, members, options, answers);
  const name = (id: MemberId) => members[id]?.name ?? expected[id] ?? id;
  const saidYes = (id: string) =>
    Object.entries(answers[id] ?? {})
      .filter(([, answer]) => answer === "yes")
      .map(([who]) => ({ id: who, name: name(who) }));

  const failed = failure && !failure.ok && <Notice>{failure.reason === "refused" ? "This was not saved." : "No connection"}</Notice>;

  const show = (id: string) =>
    requestAnimationFrame(() => document.getElementById(`date-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  const add = async (from: string, to: string) => {
    const id = dateOptionId(from, to);
    const result = await addOption(tripId, from, to, memberId, options[id] !== undefined);
    report(result);
    if (!result.ok) return;
    setAdding(false);
    show(id);
  };
  // From "Change the dates", a confirm names the one it replaces, so it never overwrites one another organizer made meanwhile.
  const confirm = (id: string) => void confirmDates(tripId, id, options[id], memberId, standing?.at).then(report);
  const keep = confirmedId === null ? "" : weekdayRange(options[confirmedId].from, options[confirmedId].to);

  return (
    <>
      {failed}
      {isOrganizer && ids.length > 0 && (
        <Notice>
          <b>Organizer view.</b> {missing.length} have not answered: {missing.map((person) => initials(person.name)).join(", ")}
        </Notice>
      )}
      {/* The way back comes first, as the main button, and takes the focus from "Change the dates" in the flyer. */}
      {changing && (
        <button type="button" className="btn sm dates-keep" autoFocus onClick={onClose}>
          Keep {keep}
        </button>
      )}
      {ids.length === 0 && <p className="sub">No dates to vote on yet.</p>}
      {ids.map((id) => {
        const option = options[id];
        const counts = summary(option, answers[id]);
        const yes = saidYes(id);
        const adder = option.addedBy === undefined ? null : option.addedBy === memberId ? "you" : initials(name(option.addedBy));
        const othersVoted = Object.keys(answers[id] ?? {}).some((who) => who !== option.addedBy);
        const isConfirmed = id === confirmedId;
        // An organizer removes any option that is not confirmed, votes or not; the adder only while nobody else has voted.
        const removable = !isConfirmed && (isOrganizer || (!othersVoted && option.addedBy !== undefined && option.addedBy === memberId));
        return (
          <article key={id} id={`date-${id}`} className={`opt${id === lead ? " lead" : ""}`} aria-label={weekdayRange(option.from, option.to)}>
            <div className="top">
              <div>
                <h3>{weekdayRange(option.from, option.to)}</h3>
                <p className="meta">
                  {/* No-break spaces keep each count with its word when the line wraps. */}
                  {`${stayLength(counts.nights)} · ${counts.yes}\u00a0yes · ${counts.maybe}\u00a0maybe · ${counts.no}\u00a0no`}
                  {adder && ` · added\u00a0by\u00a0${adder}`}
                </p>
              </div>
              {isConfirmed ? (
                <span className="tag acc">Confirmed</span>
              ) : (
                id === lead && <span className="tag acc">Most yes</span>
              )}
            </div>
            <div className="seg3" role="group" aria-label="Your answer">
              {CHOICES.map(({ answer, label }) => (
                <button
                  key={answer}
                  type="button"
                  aria-pressed={answers[id]?.[memberId] === answer}
                  onClick={() => void saveAnswer(tripId, id, memberId, answer).then(report)}
                >
                  {label}
                </button>
              ))}
            </div>
            {isOrganizer && yes.length > 0 && (
              <div className="who" style={{ marginTop: 10 }}>
                <Avatars people={yes} you={memberId} />
                <span className="cap">said yes</span>
              </div>
            )}
            {(isOrganizer && !isConfirmed) || removable ? (
              <div className="opt-actions">
                {isOrganizer && !isConfirmed && (
                  <button type="button" className={`btn sm${id === lead ? "" : " sec"}`} onClick={() => confirm(id)}>
                    Confirm these dates
                  </button>
                )}
                {removable && (
                  <button type="button" className="remove" aria-label={`Remove ${weekdayRange(option.from, option.to)}`} onClick={() => void removeOption(tripId, id).then(report)}>
                    Remove
                  </button>
                )}
              </div>
            ) : null}
          </article>
        );
      })}
      {info && (
        <button type="button" className="btn sec dates-add" onClick={() => setAdding(true)}>
          <Icon name="plus" />
          Add dates
        </button>
      )}
      {!isOrganizer && ids.length > 0 && missing.length > 0 && (
        <div className="dates-missing">
          <Avatars people={missing} />
          <span className="cap">Not answered yet: {missing.map((person) => initials(person.name)).join(", ")}</span>
        </div>
      )}
      {changing && (
        <button type="button" className="dates-reopen" onClick={() => void undoDates(tripId, memberId).then(report)}>
          Open the vote again
        </button>
      )}
      {info && <AddDatesSheet open={adding} season={info.season} onClose={() => setAdding(false)} onAdd={add} />}
    </>
  );
}
