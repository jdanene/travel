import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { BULLET, plainMarks, readLines } from "../lib/marks";
import { drawLines, readField } from "./marksFieldDom";
import "./MarksField.css";

type Format = "bold" | "italic" | "underline" | "bullets";

/** Each format's browser command, button and shortcut key (bullets have none: "- " starts one). */
const FORMATS: { id: Format; command: string; name: string; key?: string; sign: ReactNode }[] = [
  { id: "bold", command: "bold", name: "Bold", key: "B", sign: <b>B</b> },
  { id: "italic", command: "italic", name: "Italic", key: "I", sign: <i>I</i> },
  { id: "underline", command: "underline", name: "Underline", key: "U", sign: <u>U</u> },
  {
    id: "bullets",
    command: "insertUnorderedList",
    name: "Bullets",
    sign: (
      <svg className="i" viewBox="0 0 24 24" width={20} height={20} aria-hidden="true">
        <path d="M9.5 6.5h10M9.5 12h10M9.5 17.5h10M4.75 6.5h.01M4.75 12h.01M4.75 17.5h.01" />
      </svg>
    ),
  },
];

/** What a caller can do to the field beyond reading and setting its words. */
export interface MarksHandle {
  /** Puts the cursor back where it was, or at the end. Call it inside a tap, so a phone raises its keyboard. */
  focus(): void;
  /** Puts words in at the cursor without focusing the field; spaced adds a space before them when a word is there. */
  insert(words: string, spaced: boolean): void;
  /**
   * Starts words at the cursor (or the end) that each later call replaces, for speech that firms up as it is
   * heard: the Feed's mic. A space goes before them when a word is there. Each call returns true when the words
   * did not all fit.
   */
  live(): (words: string) => boolean;
}

interface MarksFieldProps {
  /** The words as stored (lib/marks.ts). */
  value: string;
  onChange: (value: string) => void;
  /** The field's name for a screen reader. */
  label: string;
  /** The most characters of words it takes; the styles do not count. */
  maxLength: number;
  placeholder?: string;
  invalid?: boolean;
  /** True while the caller saves: the field keeps its focus and words but takes no change. */
  readOnly?: boolean;
  /** Ctrl+Enter or ⌘Enter. */
  onSubmit?: () => void;
}

/**
 * The field for formatted words: a poll's question (owner, 1 Dec 2026) and
 * the itinerary (exception 67, "same text edit that the poll has"), with
 * the only formatting they have: bold, italic, underline and bullets. What you see is what is
 * posted; no symbols show. Ctrl or ⌘ with B, I or U turns a style on or off
 * for the selected words, or for what is typed next, and "- " at the start
 * of a line makes it a bullet. The four buttons over the words do the same
 * and show what is on at the cursor. Enter starts the next line or bullet;
 * Enter on an empty bullet ends the list, and Backspace at a bullet's start
 * takes the bullet off.
 *
 * The browser's own editing does the work, so its undo and an iPhone's
 * B I U menu work too. Words are pasted plain, and their lines that start
 * with "- " or "•" become bullets. Typing stops at maxLength characters, as
 * in the other fields; the styles do not count.
 *
 * Inputs: value, onChange, label, maxLength, placeholder, invalid, readOnly and onSubmit, as above; ref — a MarksHandle.
 * Output: the buttons and the field.
 * Examples (checked on the emulator in Chrome, and on an iPhone simulator):
 *   select "Option 1", Ctrl+B            → "<b>Option 1</b>"; B is on
 *   type "- Bali", Enter, "Bangkok"      → two bullets, "• Bali\n• Bangkok"
 *   paste "Pack:\n- Passport" from Notes → "Pack:", then a bullet
 */
export const MarksField = forwardRef<MarksHandle, MarksFieldProps>(function MarksField({ value, onChange, label, maxLength, placeholder, invalid = false, readOnly = false, onSubmit }, ref) {
  const box = useRef<HTMLDivElement>(null);
  // The text the field shows now, so it is drawn again only when the caller sets other words.
  const shown = useRef("");
  // Where the cursor was last, for a button or the emoji panel that took the focus.
  const caret = useRef<Range | null>(null);
  const [on, setOn] = useState("");
  // Read by the field's own listeners, which are set once.
  const locked = useRef(readOnly);
  locked.current = readOnly;
  const max = useRef(maxLength);
  max.current = maxLength;

  useLayoutEffect(() => {
    if (value === shown.current) return;
    shown.current = value;
    caret.current = null;
    box.current!.replaceChildren(value === "" ? "" : drawLines(readLines(value)));
  }, [value]);

  const look = () => {
    const selection = document.getSelection();
    if (document.activeElement !== box.current || !selection?.rangeCount) return;
    caret.current = selection.getRangeAt(0).cloneRange();
    setOn(FORMATS.filter((format) => document.queryCommandState(format.command)).map((format) => format.id).join(" "));
  };
  useEffect(() => {
    document.addEventListener("selectionchange", look);
    return () => document.removeEventListener("selectionchange", look);
  }, []);

  const changed = () => {
    const now = readField(box.current!);
    look();
    if (now === shown.current) return;
    // A browser leaves a <br> behind in an emptied field; without it the placeholder shows where the cursor is.
    if (now === "") box.current!.replaceChildren();
    shown.current = now;
    onChange(now);
  };

  /** The cursor's last place, or the end of the last line. */
  const place = (): Range => {
    if (caret.current && box.current!.contains(caret.current.startContainer)) return caret.current;
    const end = document.createRange();
    let last: Node = box.current!;
    while (last.lastChild && !(last.lastChild instanceof HTMLBRElement)) last = last.lastChild;
    end.selectNodeContents(last);
    end.collapse(last instanceof Element && last.lastChild !== null);
    return end;
  };

  const focus = () => {
    if (document.activeElement === box.current) return;
    const at = place();
    box.current!.focus({ preventScroll: true });
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(at);
  };

  const run = (command: string, words?: string) => {
    if (locked.current) return;
    focus();
    // Tags, not CSS: <b> rather than a styled <span>.
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand(command, false, words);
    changed();
  };

  /** How many more characters fit, counting what is selected as free. */
  const room = () => max.current - plainMarks(readField(box.current!)).length + (document.getSelection()?.toString().length ?? 0);

  useImperativeHandle(ref, () => ({
    focus,
    insert: (words, spaced) => {
      const at = place();
      const piece = document.createTextNode(spaced && /\S$/.test(upTo(at, "li, div").toString()) ? ` ${words}` : words);
      if (locked.current || piece.data.length > max.current - plainMarks(readField(box.current!)).length) return;
      at.deleteContents();
      at.insertNode(piece);
      at.setStartAfter(piece);
      at.collapse(true);
      caret.current = at;
      changed();
    },
    live: () => {
      const at = place();
      const lead = /\S$/.test(upTo(at, "li, div").toString()) ? " " : "";
      const piece = document.createTextNode("");
      at.deleteContents();
      at.insertNode(piece);
      return (words) => {
        if (locked.current || !box.current!.contains(piece)) return true;
        const room = max.current - (plainMarks(readField(box.current!)).length - piece.data.length);
        const whole = words ? lead + words : "";
        const fits = whole.length <= room;
        piece.data = fits ? whole : whole.slice(0, Math.max(0, room)).trimEnd();
        const end = document.createRange();
        end.setStartAfter(piece);
        caret.current = end;
        changed();
        return !fits;
      };
    },
  }));

  // React has no plain beforeinput event, the one that can still stop an input.
  useEffect(() => {
    const field = box.current!;
    const before = (event: InputEvent) => {
      if (locked.current) return event.preventDefault();
      if (event.inputType === "deleteContentBackward" && startsBullet()) {
        event.preventDefault();
        run("insertUnorderedList");
        return;
      }
      const adds = event.inputType === "insertParagraph" || event.inputType === "insertLineBreak" ? 1 : event.inputType.startsWith("insert") ? (event.data?.length ?? 0) : 0;
      if (adds > 0 && adds > room()) event.preventDefault();
    };
    field.addEventListener("beforeinput", before);
    return () => field.removeEventListener("beforeinput", before);
  }, []);

  const onInput = (event: { nativeEvent: Event }) => {
    const { inputType, data } = event.nativeEvent as InputEvent;
    // Not on undo, which brings the "- " back as typed.
    if (inputType === "insertText" || inputType === "insertCompositionText") startBullet(data?.length ?? 0);
    // Dropped words may bring other styles with them; drawn again from what was read, they are gone.
    if (inputType === "insertFromDrop") box.current!.replaceChildren(drawLines(readLines(readField(box.current!))));
    changed();
  };

  /** Turns a line into a bullet when the letters just put in (how many) completed its "- ", alone or with words after it. */
  const startBullet = (added: number) => {
    const selection = document.getSelection();
    const node = selection?.anchorNode;
    if (!selection?.isCollapsed || !(node instanceof Text) || node.parentElement?.closest("li")) return;
    const typed = node.data.slice(0, selection.anchorOffset);
    if (!/^-[ \u00a0]/.test(typed) || typed.length - added >= 2 || !startsLine(node, box.current!)) return;
    selection.setBaseAndExtent(node, 0, node, 2);
    document.execCommand("delete");
    document.execCommand("insertUnorderedList");
    if (typed.length > 2 && selection.anchorNode instanceof Text) selection.collapse(selection.anchorNode, typed.length - 2);
  };

  const paste = (words: string) => {
    const lines = words
      .replace(/\r\n?/g, "\n")
      .slice(0, Math.max(0, room()))
      // Never half of an emoji at the cut.
      .replace(/[\ud800-\udbff]$/, "")
      .split("\n")
      .map((line) => line.replace(/^\s*[-•]\s+/, BULLET));
    if (lines.length === 1 && !lines[0].startsWith(BULLET)) return run("insertText", lines[0]);
    const holder = document.createElement("div");
    const plain = { bold: false, italic: false, underline: false };
    holder.append(
      drawLines(
        lines.map((line) => {
          const bullet = line.startsWith(BULLET);
          const text = bullet ? line.slice(BULLET.length) : line;
          return { bullet, runs: text ? [{ text, ...plain }] : [] };
        }),
      ),
    );
    run("insertHTML", holder.innerHTML);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.nativeEvent.isComposing) return;
    const format = FORMATS.find(({ key }) => key === event.key.toUpperCase());
    if (!format && event.key !== "Enter") return;
    event.preventDefault();
    if (format) run(format.command);
    else onSubmit?.();
  };

  return (
    <div className="qf">
      <div className="qf-tools" role="toolbar" aria-label="Formatting">
        {FORMATS.map(({ id, command, name, key, sign }) => (
          <button
            key={id}
            type="button"
            aria-label={name}
            aria-pressed={on.split(" ").includes(id)}
            title={key ? `${name} (${/Mac|iP/.test(navigator.platform) ? "⌘" : "Ctrl+"}${key})` : `${name} (type - and a space)`}
            // The field keeps its focus, so the keyboard stays up and the words stay selected.
            onPointerDown={(event) => event.preventDefault()}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => run(command)}
          >
            {sign}
          </button>
        ))}
      </div>
      <div
        ref={box}
        className={`qf-words${value === "" ? " empty" : ""}`}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        aria-invalid={invalid}
        aria-readonly={readOnly || undefined}
        aria-busy={readOnly || undefined}
        aria-placeholder={placeholder}
        data-placeholder={placeholder}
        onInput={onInput}
        onKeyDown={onKeyDown}
        onPaste={(event) => {
          event.preventDefault();
          // A photo alone brings no words: nothing to paste, and a selection stays.
          const words = event.clipboardData.getData("text/plain");
          if (words) paste(words);
        }}
      />
    </div>
  );
});

/** True when the cursor is before a bullet's first word. */
function startsBullet(): boolean {
  const selection = document.getSelection();
  if (!selection?.rangeCount || !selection.isCollapsed) return false;
  const at = selection.getRangeAt(0);
  const inBullet = (at.startContainer instanceof Element ? at.startContainer : at.startContainer.parentElement)?.closest("li");
  const before = upTo(at, "li");
  return !!inBullet && before.toString() === "" && !before.cloneContents().querySelector("br");
}

/** What is between the start of the nearest element of this kind and the cursor; empty without one. */
function upTo(cursor: Range, kind: string): Range {
  const { startContainer: node, startOffset } = cursor;
  const row = (node instanceof Element ? node : node.parentElement)?.closest(kind);
  const before = cursor.cloneRange();
  before.setEnd(node, startOffset);
  if (row) before.setStart(row, 0);
  return before;
}

/** True when nothing comes before this node on its line. */
function startsLine(node: Node, field: Node): boolean {
  for (let at: Node = node; at !== field; at = at.parentNode!) {
    // A block starts its own line, even after a first line the browser left bare.
    if (at instanceof HTMLElement && /^(DIV|P)$/.test(at.tagName)) return true;
    let before = at.previousSibling;
    while (before instanceof Text && before.data === "") before = before.previousSibling;
    if (before) return before instanceof HTMLElement && /^(BR|DIV|P|UL|OL)$/.test(before.tagName);
  }
  return true;
}
