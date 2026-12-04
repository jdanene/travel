import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "../../../components/Icon";
import { Notice } from "../../../components/Notice";
import { buzz } from "../../../lib/buzz";
import type { WriteFailure } from "../../../lib/db";
import type { MemberId } from "../../../types/trip";
import { rename, type CrewView } from "../api/crew";
import { checkName, MAX_NAME, type NameCheck } from "../lib/crew";
import "./NameEdit.css";

/** How long a rename may wait before the field says it has no connection; the write still lands later. */
const SLOW_MS = 5000;

/** The line under the field for each name checkName() refuses. */
const WHY: Record<Exclude<Extract<NameCheck, { ok: false }>["why"], "unchanged">, string> = {
  empty: "Type a name.",
  long: `Use ${MAX_NAME} characters or fewer.`,
  taken: "Someone already has that name.",
};

interface NameEditProps {
  tripId: string;
  memberId: MemberId;
  crew: CrewView;
  /** The field's label: "Your name" in your own sheet, "Name" in the crew sheet. */
  label: string;
  /** The look of the name at rest, from the place that shows it. */
  className?: string;
}

/**
 * A member's name, changed in place (design exception 66): the name is a
 * button with a small pencil; a tap turns it into the field with the name
 * in it, selected. Enter or leaving the field saves; Escape puts the name
 * back. The member's id never changes, so every place that shows the
 * member reads the new name when the write lands. The caller decides who
 * may tap: the member in their own sheet, an organizer in the crew sheet.
 *
 * Inputs: the trip, the member, the crew view (for the duplicate check),
 * the field's label, and the class of the name at rest.
 * Output: the button, or the field. The same name closes the field with no
 * write. An empty name, or one another friend has (in any case), keeps the
 * field open with one line under it, and nothing is saved. A refused write
 * keeps the field and the typed name with "This was not saved."; with no
 * answer for five seconds it says "No connection", and the write lands when
 * the connection is back. Nothing retries by itself.
 * Examples (checked on the emulator at 375 px and 1650 px):
 *   RB taps "RB", types "Robert", Enter → "Robert" in the sheet, the crew list and the Feed; a short buzz
 *   RB types "KA"                       → "Someone already has that name."; the field stays
 *   RB clears the field, Enter          → "Type a name."
 *   RB taps "RB", Escape                → "RB" again, and the sheet stays open
 */
export function NameEdit({ tripId, memberId, crew, label, className = "" }: NameEditProps) {
  const name = crew.byId[memberId]?.name ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<WriteFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  const mounted = useRef(true);
  // The field's blur also fires as it closes; these keep that blur from saving twice or saving a cancelled name.
  const editing = useRef(false);
  const saving = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // After the field closes, focus goes back to the name, so the keyboard user stays where they were.
  useEffect(() => {
    if (draft !== null || !refocus.current) return;
    refocus.current = false;
    button.current?.focus();
  });

  const open = () => {
    editing.current = true;
    setDraft(name);
  };

  const close = (focusName: boolean) => {
    editing.current = false;
    refocus.current = focusName;
    setDraft(null);
    setError(null);
    setFailure(null);
  };

  if (draft === null) {
    return (
      <button
        ref={button}
        type="button"
        className={`name-edit ${className}`}
        onClick={open}
        aria-label={`${label}: ${name}. Change it`}
      >
        <span className="name-edit-text">{name}</span>
        <Icon name="edit" size={14} />
      </button>
    );
  }

  const save = async (focusName: boolean) => {
    if (!editing.current || saving.current) return;
    const check = checkName(draft, memberId, crew.byId, crew.expected);
    if (!check.ok) {
      if (check.why === "unchanged") return close(focusName);
      setFailure(null);
      return setError(WHY[check.why]);
    }
    saving.current = true;
    setBusy(true);
    setError(null);
    setFailure(null);
    const timer = window.setTimeout(() => mounted.current && setSlow(true), SLOW_MS);
    const result = await rename(tripId, memberId, check.name);
    window.clearTimeout(timer);
    saving.current = false;
    if (!mounted.current) return;
    setBusy(false);
    setSlow(false);
    if (!result.ok) return setFailure(result.reason);
    buzz();
    close(focusName);
  };

  return (
    <form
      className="name-edit-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save(true);
      }}
    >
      <label className="field">
        <small>{label}</small>
        <input
          value={draft}
          maxLength={MAX_NAME}
          autoFocus
          autoComplete="off"
          enterKeyHint="done"
          readOnly={busy}
          aria-busy={busy}
          aria-invalid={error !== null}
          aria-describedby={error ? `${id}-error` : undefined}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
          }}
          onBlur={() => void save(false)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            // Escape belongs to the name here, not to the sheet around it.
            event.preventDefault();
            event.stopPropagation();
            if (!saving.current) close(true);
          }}
        />
      </label>
      {error && (
        <p id={`${id}-error`} className="field-error" role="alert">
          {error}
        </p>
      )}
      {failure ? <Notice>{failure === "refused" ? "This was not saved." : "No connection"}</Notice> : slow && <Notice>No connection</Notice>}
    </form>
  );
}
