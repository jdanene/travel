import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from "react";
import { createPortal, flushSync } from "react-dom";
import { Icon } from "../../../components/Icon";
import { failureWords } from "../../../components/noticeWords";
import type { WriteResult } from "../../../lib/db";
import type { KlipyItem } from "../lib/klipy";
import { MAX_OPTION, MAX_TEXT, readyDraft, type Draft } from "../lib/lines";
import { carried, MAX_PICTURES } from "../lib/pictures";
import { plainMarks, writeMarks } from "../../../lib/marks";
import { withEmoteTokens, type EmojiChoice } from "../lib/reactions";
import { AttachButton, DropTarget, Tray, TRAY_FULL, useFileDrop, useTray, type Ready } from "./Attach";
import { MessagePicker } from "./Pickers";
import { MarksField, type MarksHandle } from "../../../components/MarksField";
import { intoTextarea, useDictation } from "../lib/useDictation";
import { cannotText } from "../lib/textWords";
import { MAX_MESSAGE } from "../../../lib/texts";
import { ConfirmText, MIC_WORDS, MicTip, sendText, TextLine, WhereChoice, type Texting, type TextState, type Where } from "./FeedText";

/** The line the bar is answering: its id, and who or what it answers ("KA", or an automatic line's words). */
export interface ReplyTarget {
  id: string;
  label: string;
}

interface ComposerProps {
  /** The field's placeholder and name: "Message". */
  placeholder: string;
  /**
   * Sends the draft: a message, a poll, or in reply mode a reply, with the pictures waiting in the bar (none in
   * reply mode; the words may be empty when there are pictures). The bar clears before this settles; a failure
   * brings the words back with the reason, unless the Feed keeps the whole message to try again (a message with pictures).
   */
  onSend: (draft: Draft, pictures: Ready[]) => Promise<WriteResult>;
  /** Sends a GIF or sticker from the emoji panel: a message, or in reply mode a reply. */
  onGif?: (item: KlipyItem) => Promise<WriteResult>;
  /** Reply mode: the line answered, or null for a plain message. */
  replyTo?: ReplyTarget | null;
  /** Leaves reply mode (the × on the strip). */
  onCancelReply?: () => void;
  /** The field, for a caller that must focus it inside a tap ("Reply" on a line), so iOS raises the keyboard. */
  fieldRef?: React.MutableRefObject<HTMLTextAreaElement | null>;
  /** The whole chat (the Feed's card), where photos may be dropped; the drop target is drawn over it. */
  dropZone: React.RefObject<HTMLElement>;
  /** A joined member may also text the crew ("Feed + text", design exception 73); absent for anyone else. */
  texting?: Texting;
  /** The mic tip, while this member has not seen it (design exception 74); absent once seen. */
  micTip?: { onSeen: () => void };
}

/** The line under the bar when pictures are pasted or dropped in reply mode (design exception 68). */
const NO_PICTURES_IN_REPLY = "Pictures can't go with a reply.";
/** The line under the bar when a picture from a web page is dropped as its address, not as a file. */
const SAVE_FIRST = "Save the picture first, then drop it here.";

/** How many option fields a new poll starts with (the mock's Option 1, 2 and 3 (optional)). */
const FIRST_OPTIONS = 3;

/**
 * The message bar, as on Discord: one floating rounded bar, slightly
 * lighter than the page, holding a plain "+", the field ("Message"), a
 * round emoji button, and the send arrow, which appears only once there is
 * something to send. "+" opens the extras; the one extra is Poll, which
 * turns the message into a question with 2 to 4 options shown above the
 * bar. The question has its own field in the bar, which can be formatted
 * (MarksField); there Enter starts a line or a bullet, and Ctrl+Enter or
 * ⌘Enter posts. The emoji button opens the Emoji | GIFs | Stickers panel: an emoji
 * goes in at the cursor (an emote shows as ":name:" and is stored as
 * Discord's <:name:id>), a GIF or sticker sends at once.
 *
 * It is the Feed's only text box. In reply mode a thin strip over the
 * field says "Replying to KA" with an × to leave; "+" and Poll are hidden;
 * whatever is sent, words or a GIF, goes into that line's thread. Words
 * typed stay in the bar when reply mode starts or ends; a poll being
 * written waits, hidden, until it does.
 *
 * The photo button beside it adds the friend's own photos and GIFs, up to
 * four, which wait over the bar with an × each until sent with the words
 * (design exception 68); a reply has none, so in reply mode the button
 * goes and the pictures wait, hidden, as a poll does. A photo pasted into
 * any field of the bar, or dropped anywhere on the chat (dropZone), joins
 * the same pictures; its words, if it brought any, paste as always, unless
 * they are only the file's name. In reply mode a pasted or dropped photo
 * stays out, and the line under the bar says why.
 *
 * Sending clears the bar at once and keeps the keyboard up; the line shows
 * in the list straight away (the caller marks it "Sending…"). A failed send
 * brings the words back, if the field is still empty, and says why under
 * the bar. On a phone Return adds a line; with a mouse and keyboard, Enter
 * sends and Shift+Enter adds a line. The field keeps 16 px text, so iOS
 * does not zoom, and it scrolls itself above the keyboard as it opens.
 *
 * The mic beside the photo button speaks the message (design exception
 * 73): tap, talk, and the words land in the field at the cursor, where they
 * stay editable; tap again ("Stop") to end. Typing, Send, reply mode, a
 * poll starting or ending and the length limit all stop it. A member who
 * has joined also gets "Feed only" or "Feed + text" under Send: Feed + text
 * asks first (people, most it can cost, the text), then posts and texts at
 * once; the post never waits on the text, and the text's outcome shows in
 * one line under the bar. Replies go to the Feed only.
 *
 * Inputs: placeholder, onSend, onGif, replyTo, onCancelReply, fieldRef, dropZone, texting and micTip, as above.
 * Output: the bar.
 * Examples (checked on the emulator at 390 px and 1650 px):
 *   type "Hi" → the send arrow scales in; Enter on a laptop → the bar clears, the line lands at the foot of the feed
 *   "+", then "Poll" → three option fields slide in above the bar; the field reads "Ask a question", with B, I, U and bullets over it
 *   replyTo KA's line → "Replying to KA ×" over the field, no "+"; send → the reply lands in KA's thread
 *   😀, then 🔥 → "🔥" at the cursor; the panel stays for more
 *   paste a screenshot into "Message" → a tile over the bar; in reply mode → "Pictures can't go with a reply."
 */
export function Composer({ placeholder, onSend, onGif, replyTo = null, onCancelReply, fieldRef, dropZone, texting, micTip }: ComposerProps) {
  const [text, setText] = useState("");
  const [picking, setPicking] = useState(false);
  const emojiButton = useRef<HTMLButtonElement>(null);
  // The emotes picked into this message, name to id, so ":name:" is stored as <:name:id> (reactions.ts).
  const emotes = useRef<Record<string, string>>({});
  // Where the cursor was when the field lost focus to the emoji panel.
  const caret = useRef<[number, number] | null>(null);
  const [options, setOptions] = useState<string[] | null>(null);
  // A poll's question, with its formatting (marks.ts). The message's words wait in text meanwhile.
  const [question, setQuestion] = useState("");
  const questionField = useRef<MarksHandle>(null);
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ownField = useRef<HTMLTextAreaElement | null>(null);
  const field = fieldRef ?? ownField;
  const form = useRef<HTMLFormElement>(null);
  // A reply is words or a GIF, never a poll: in reply mode the poll fields wait, hidden.
  const polling = options !== null && !replyTo;
  const tray = useTray();
  // Pictures go with a message or a poll, never a reply; words may be left out when there are pictures.
  const pictures = replyTo ? [] : tray.ready;
  const words = readyDraft({ text: withEmoteTokens(polling ? question : text, emotes.current), options: polling ? options : undefined });
  const draft = pictures === null ? null : (words ?? (!polling && pictures.length > 0 ? { text: "" } : null));
  // What is typed now, for a failed send to see when it comes back.
  const typed = useRef("");
  typed.current = polling ? question : text;
  useAboveKeyboard(form, field);

  // The mic: its words go into the field in use, the question while a poll is written.
  const micButton = useRef<HTMLButtonElement>(null);
  const dictation = useDictation(() => {
    if (polling) {
      const put = questionField.current?.live();
      return put ? (heard) => put(heard.trim().replace(/\s+/g, " ")) : null;
    }
    return intoTextarea(field.current, (words) => {
      setText(words);
      setError(null);
    });
  });
  const stopListening = dictation.stop;
  useEffect(() => stopListening(), [replyTo?.id, polling, stopListening]);

  // Feed only or Feed + text: only a member who has joined may text, and a reply goes to the Feed only.
  const [chosen, setWhere] = useState<Where>("feed");
  const where: Where = texting && !replyTo ? chosen : "feed";
  const textWords = polling ? plainMarks(question) : text;
  const noText = where === "text" ? cannotText(textWords, MAX_MESSAGE) : null;
  const [confirming, setConfirming] = useState<string | null>(null);
  const [texted, setTexted] = useState<TextState | null>(null);
  // Membership lost while the confirm is open: it closes and nothing goes.
  useEffect(() => {
    if (where === "feed") setConfirming(null);
  }, [where]);

  // Picked, pasted or dropped: the one way into the tray. A reply carries no pictures, so it says so instead.
  const takePictures = (files: File[]) => {
    if (files.length === 0) return;
    if (replyTo) return setError(NO_PICTURES_IN_REPLY);
    setError(null);
    void tray.add(files);
  };
  // The reply's refusal goes with the reply.
  useEffect(() => {
    if (!replyTo) setError((line) => (line === NO_PICTURES_IN_REPLY ? null : line));
  }, [replyTo]);
  const dragging = useFileDrop(dropZone, { onFiles: takePictures, onWebPicture: () => setError(replyTo ? NO_PICTURES_IN_REPLY : SAVE_FIRST) });

  // A photo on the clipboard joins the tray; words with it paste as usual, unless they are only its file name.
  const pastePictures = (event: ClipboardEvent<HTMLFormElement>) => {
    const { files, namesOnly } = carried(event.clipboardData);
    if (files.length === 0) return;
    if (namesOnly) {
      event.preventDefault();
      event.stopPropagation();
    }
    takePictures(files);
  };

  // The menu shuts on Escape and on a tap anywhere else.
  useEffect(() => {
    if (!menu) return;
    const shut = (event: Event) => {
      const outside = !form.current?.querySelector(".msg-plus-wrap")?.contains(event.target as Node);
      if (event.type === "keydown" ? (event as globalThis.KeyboardEvent).key === "Escape" : outside) setMenu(false);
    };
    document.addEventListener("pointerdown", shut);
    document.addEventListener("keydown", shut);
    return () => {
      document.removeEventListener("pointerdown", shut);
      document.removeEventListener("keydown", shut);
    };
  }, [menu]);

  const send = (event?: FormEvent) => {
    event?.preventDefault();
    stopListening();
    if (!draft || confirming !== null) return;
    if (where === "text") {
      if (!noText) setConfirming(textWords.trim());
      return;
    }
    post();
  };

  // Posts what the bar holds, and with a confirmed Feed + text sends the text alongside, never waiting on it.
  const post = (text_?: { words: string; count: number }) => {
    if (!draft) return;
    if (text_ && texting) sendText(texting, text_.words, text_.count, setTexted);
    else setTexted(null);
    setWhere("feed");
    const kept = { text, question, options, emotes: emotes.current };
    const sent = replyTo ? [] : tray.take();
    emotes.current = {};
    if (polling) {
      // The question's field goes; the message field takes the focus first, so a phone's keyboard stays up.
      field.current?.focus({ preventScroll: true });
      setQuestion("");
      setOptions(null);
    } else setText("");
    setMenu(false);
    setError(null);
    tray.clearError();
    void onSend(draft, sent).then((result) => {
      if (result.ok) return;
      // Bring the words back only into an empty bar, so nothing typed since is lost.
      if (field.current && typed.current === "") {
        emotes.current = kept.emotes;
        if (polling) {
          setQuestion(kept.question);
          setOptions(kept.options);
        } else setText(kept.text);
      }
      setError(failureWords(result.reason, "Not sent: only friends on the trip can post."));
    });
  };

  // Puts an emoji (or an emote's ":name:") in at the cursor, and keeps the cursor after it.
  const insert = (choice: EmojiChoice) => {
    if (polling) {
      if (choice.kind === "emote") emotes.current[choice.emote.name] = choice.emote.id;
      questionField.current?.insert(choice.kind === "emote" ? `:${choice.emote.name}: ` : emojiText(choice.char), choice.kind === "emote");
      return;
    }
    const input = field.current;
    const [start, end] = caret.current ?? [text.length, text.length];
    let piece: string;
    if (choice.kind === "emote") {
      emotes.current[choice.emote.name] = choice.emote.id;
      piece = `:${choice.emote.name}:`;
      if (start > 0 && !/\s$/.test(text.slice(0, start))) piece = ` ${piece}`;
      piece += " ";
    } else piece = emojiText(choice.char);
    if (text.length - (end - start) + piece.length > MAX_TEXT) return;
    const next = text.slice(0, start) + piece + text.slice(end);
    setText(next);
    if (error) setError(null);
    caret.current = [start + piece.length, start + piece.length];
    requestAnimationFrame(() => input?.setSelectionRange(start + piece.length, start + piece.length));
  };

  // Back to the field, the cursor where the last emoji went in. At once, inside the tap: iOS raises the keyboard
  // only for a focus made during the tap itself, never for one in a later frame.
  const backToField = () => {
    if (polling) return questionField.current?.focus();
    field.current?.focus({ preventScroll: true });
    if (caret.current) field.current?.setSelectionRange(caret.current[0], caret.current[1]);
  };

  const sendGif = (item: KlipyItem) => {
    setPicking(false);
    setError(null);
    void onGif?.({ ...item }).then((result) => {
      if (!result.ok) setError(failureWords(result.reason, "Not sent: only friends on the trip can post."));
    });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    // A phone's Return adds a line; a desk keyboard's Enter sends.
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    event.preventDefault();
    send();
  };

  const startPoll = () => {
    stopListening();
    // Drawn at once, so the question's field is there to focus inside the tap (iOS raises the keyboard only then).
    flushSync(() => {
      setQuestion(writeMarks([{ text, bold: false, italic: false, underline: false }]));
      setText("");
      setOptions(Array(FIRST_OPTIONS).fill(""));
      setMenu(false);
    });
    questionField.current?.focus();
  };

  // Back to a message, which has no formatting: the words stay.
  const endPoll = () => {
    setText([text, plainMarks(question)].filter(Boolean).join("\n"));
    setQuestion("");
    setOptions(null);
  };

  // Taps on the round buttons keep the field focused, so the keyboard stays up as on an iPhone.
  const keepFocus = { onPointerDown: (event: { preventDefault: () => void }) => event.preventDefault(), onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault() };

  return (
    <form ref={form} className="msg" onSubmit={send} onPasteCapture={pastePictures} onKeyDownCapture={stopListening} data-answering={replyTo?.id}>
      {!replyTo && (
        <div className={`msg-poll${options ? " open" : ""}`} aria-hidden={!options}>
          <div className="msg-poll-in">
            {options && (
              <div className="msg-poll-box" role="group" aria-labelledby="msg-poll-title">
                <p className="msg-poll-head">
                  <Icon name="poll" size={16} />
                  <b id="msg-poll-title">Poll</b>
                  <span>2 to 4 options. Everyone sees the votes and who voted.</span>
                </p>
                <button type="button" className="msg-poll-off" aria-label="Make it a message" onClick={endPoll}>
                  <Icon name="close" size={18} />
                </button>
                {options.map((option, index) => (
                  <input
                    key={index}
                    className="msg-opt"
                    aria-label={`Option ${index + 1}`}
                    placeholder={index < 2 ? `Option ${index + 1}` : `Option ${index + 1} (optional)`}
                    maxLength={MAX_OPTION}
                    value={option}
                    onChange={(event) => setOptions(options.map((old, at) => (at === index ? event.target.value : old)))}
                  />
                ))}
                {options.length < 4 && (
                  <button type="button" className="msg-addo" onClick={() => setOptions([...options, ""])}>
                    Add option
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      {!replyTo && <Tray staged={tray.staged} onDrop={tray.drop} />}
      {replyTo && (
        <div className="msg-reply">
          <span>
            Replying to <b>{replyTo.label}</b>
          </span>
          <button type="button" className="msg-reply-off" aria-label="Stop replying" onClick={onCancelReply} {...keepFocus}>
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
      <div className={`msg-bar${draft ? " ready" : ""}`}>
        {!replyTo && (
          <div className="msg-plus-wrap">
            <button
              type="button"
              className={`msg-icon msg-plus${menu ? " open" : ""}`}
              aria-label={menu ? "Close" : "More"}
              aria-expanded={menu}
              aria-haspopup="menu"
              onClick={() => setMenu(!menu)}
              {...keepFocus}
            >
              <Icon name="plus" size={22} />
            </button>
            <div className={`msg-menu${menu ? " open" : ""}`} role="menu" aria-hidden={!menu}>
              <button type="button" role="menuitem" tabIndex={menu ? 0 : -1} onClick={startPoll} disabled={options !== null} {...keepFocus}>
                <Icon name="poll" size={18} />
                Poll
              </button>
            </div>
          </div>
        )}
        {polling && (
          <MarksField
            ref={questionField}
            label="Question"
            maxLength={MAX_TEXT}
            placeholder="Ask a question"
            value={question}
            onChange={(words) => {
              setQuestion(words);
              if (error) setError(null);
            }}
            onSubmit={send}
          />
        )}
        {/* While a question is written the message field stays, out of sight, so "Reply" on a line can still focus it inside its tap. */}
        <label className={`msg-field${polling ? " away" : ""}`} data-value={text} aria-hidden={polling}>
          <textarea
            ref={field}
            rows={1}
            tabIndex={polling ? -1 : 0}
            value={text}
            maxLength={MAX_TEXT}
            placeholder={dictation.listening ? MIC_WORDS.listening : replyTo ? "Reply" : placeholder}
            aria-label={replyTo ? `Reply to ${replyTo.label}` : placeholder}
            enterKeyHint={window.matchMedia?.("(hover: hover) and (pointer: fine)").matches ? "send" : "enter"}
            onChange={(event) => {
              setText(event.target.value);
              if (error) setError(null);
            }}
            onKeyDown={onKeyDown}
            onBlur={(event) => {
              caret.current = [event.target.selectionStart, event.target.selectionEnd];
            }}
          />
        </label>
        {dictation.supported && (
          <button
            ref={micButton}
            type="button"
            className={`msg-icon msg-mic${dictation.listening ? " open" : ""}`}
            aria-label={dictation.listening ? "Stop" : "Speak the message"}
            aria-pressed={dictation.listening}
            onClick={dictation.toggle}
            {...keepFocus}
          >
            <Icon name={dictation.listening ? "stop" : "megaphone"} size={22} />
          </button>
        )}
        {!replyTo && (
          <AttachButton
            full={tray.staged.length >= MAX_PICTURES}
            onPick={takePictures}
            onFull={tray.refuseMore}
          />
        )}
        <button
          ref={emojiButton}
          type="button"
          className={`msg-icon msg-emoji${picking ? " open" : ""}`}
          aria-label={picking ? "Show keyboard" : onGif ? "Emoji and GIFs" : "Emoji"}
          aria-haspopup="dialog"
          aria-expanded={picking}
          onClick={() => {
            if (picking) {
              // As on Discord, the button turned keyboard: the panel goes and the keyboard comes back.
              setPicking(false);
              backToField();
              return;
            }
            if (document.activeElement === field.current) caret.current = [field.current!.selectionStart, field.current!.selectionEnd];
            setPicking(true);
          }}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" className="i smile" aria-hidden="true">
            <circle cx="12" cy="12" r="8.75" />
            <path d="M8.5 14c.9 1.3 2.1 2 3.5 2s2.6-.7 3.5-2" />
            <circle cx="9.25" cy="9.75" r="0.6" fill="currentColor" />
            <circle cx="14.75" cy="9.75" r="0.6" fill="currentColor" />
          </svg>
          <svg viewBox="0 0 24 24" width="22" height="22" className="i kb" aria-hidden="true">
            <rect x="2.75" y="6" width="18.5" height="12" rx="2.5" />
            <path d="M6.5 9.5h.01M10 9.5h.01M13.5 9.5h.01M17 9.5h.01M6.5 12.5h.01M10 12.5h.01M13.5 12.5h.01M17 12.5h.01M8.5 15.25h7" />
          </svg>
        </button>
        <button type="submit" className="msg-send" aria-label={polling ? "Post poll" : replyTo ? "Send reply" : where === "text" ? "Post and text" : "Send"} disabled={!draft || !!noText} aria-hidden={!draft} tabIndex={draft ? 0 : -1} {...keepFocus}>
          <Icon name="up" size={18} />
        </button>
      </div>
      <MessagePicker
        open={picking}
        anchor={emojiButton}
        onClose={() => {
          setPicking(false);
          // On a desktop focus goes back to the field; on a phone a tap elsewhere must not raise the keyboard.
          if (window.matchMedia("(min-width: 900px) and (hover: hover)").matches) backToField();
        }}
        onEmoji={insert}
        onGif={onGif ? sendGif : undefined}
      />
      {dragging && dropZone.current && createPortal(<DropTarget refusal={replyTo ? NO_PICTURES_IN_REPLY : tray.staged.length >= MAX_PICTURES ? TRAY_FULL : null} />, dropZone.current)}
      {texting && !replyTo && (draft || where === "text") && (
        <div className="msg-row">
          <span className="msg-why">{noText}</span>
          <WhereChoice where={where} onWhere={setWhere} />
        </div>
      )}
      {dictation.listening && (
        <p className="msg-note" role="status">
          {MIC_WORDS.listening}
        </p>
      )}
      {dictation.problem && (
        <p className="msg-error" role="alert">
          {MIC_WORDS[dictation.problem]}
        </p>
      )}
      {texted && texting && <TextLine text={texted} nameOf={texting.nameOf} />}
      {texting &&
        createPortal(
        <ConfirmText
          words={confirming}
          texting={texting}
          onClose={() => setConfirming(null)}
          onConfirm={(count) => {
            const words = confirming;
            setConfirming(null);
            if (words) post({ words, count });
          }}
        />,
          document.body,
        )}
      {micTip && dictation.supported && <MicTip mic={micButton} texting={!!texting} onSeen={micTip.onSeen} />}
      {(error ?? (replyTo ? null : tray.error)) && (
        <p className="msg-error" role="alert">
          {error ?? tray.error}
        </p>
      )}
    </form>
  );
}

/** An emoji as typed into a field: an old one-part symbol asks for its colour form. */
function emojiText(char: string): string {
  return [...char].length === 1 && char.codePointAt(0)! < 0x1f000 ? `${char}\ufe0f` : char;
}

/** Wait this long after the visible part of the page last changed before fitting the bar (the keyboard's own animation). */
const SETTLE_MS = 160;
/** Fit anyway once this long has passed, even if the visible part keeps changing. */
const SETTLE_MAX_MS = 700;
/** Where an iPhone keeps the visible part's height with the keyboard up, so the next reply can place the bar before the keyboard moves. */
const KB_VIEW_KEY = "travel.kbView";

/** True on an iPhone or iPad (an iPad reports itself as a Mac with touch). */
function isIOS(): boolean {
  return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/**
 * Keeps the whole message bar (the reply strip and poll fields too) in
 * sight above the on-screen keyboard. Safari's keyboard shrinks only the
 * visible part of the page (visualViewport), never the layout, so nothing
 * here is fixed to the bottom. While a field in the bar has focus, the
 * page's foot is padded by the keyboard's height (so the page can move up
 * far enough), and once the visible part has stopped changing the page
 * scrolls once, at once, so the bar's foot sits above the keyboard, with
 * room for Safari's floating URL pill and ^ v ✓ bar on an iPhone. If the
 * bar is taller than what is visible, the focused field wins.
 *
 * It waits for the keyboard to settle on purpose: fitting on every resize
 * and scroll of the visible part fought Safari's own panning as the
 * keyboard rose, and pushed the page up until the Feed's heading sat
 * under the status bar with the bar behind Safari's floating bars (owner's
 * iPhone, 25 Nov 2026).
 *
 * Inputs: the bar and its field. Output: nothing; sets --kb-pad on <html> while typing.
 * Examples (checked in emulation only, a frame shrunk as a keyboard would; a real iPhone is unverified):
 *   focus "Message", the visible height drops 336 px        → once it settles, the bar's foot 12 px above the new foot
 *   the same on an iPhone (iOS reported)                     → the bar's foot 116 px above it, clear of the URL pill and ^ v ✓
 *   "Reply" on a line, keyboard up                           → the "Replying to …" strip and the field both in sight
 */
function useAboveKeyboard(bar: React.RefObject<HTMLElement>, field: React.RefObject<HTMLTextAreaElement>) {
  useEffect(() => {
    const view = window.visualViewport;
    const box = bar.current;
    if (!view || !box || !field.current) return;
    const root = document.documentElement;
    const typing = () => {
      const focused = document.activeElement;
      return focused instanceof HTMLElement && box.contains(focused) ? focused : null;
    };
    const ios = isIOS();
    // Where the visible part starts inside the window. On an iPhone, offsetTop read 250 while the page showed 0
    // (iOS 26 simulator, 25 Nov 2026); pageTop less the page's own scroll matched the screen every time.
    const off = () => (ios ? Math.max(0, view.pageTop - window.scrollY) : view.offsetTop);
    // On an iPhone the visible part's height with the keyboard up, as last seen (else a first guess: a little over half).
    const seen = () => {
      let kept = 0;
      try {
        kept = Number(localStorage.getItem(KB_VIEW_KEY)) || 0;
      } catch {
        /* Storage refused: the guess serves. */
      }
      return kept > 120 && kept < window.innerHeight ? kept : Math.round(window.innerHeight * 0.53);
    };
    // iPhone only, at the moment of focus, before the keyboard moves: give the page its room and put the bar where
    // the keyboard will leave it, in one jump. Safari then has nothing to pan, so nothing moves twice.
    const prepare = () => {
      if (!ios || !typing() || view.height < window.innerHeight * 0.8) return;
      const tall = seen();
      root.style.setProperty("--kb-pad", `${window.innerHeight - tall}px`);
      root.classList.add("kb-open");
      const move = box.getBoundingClientRect().bottom - (off() + tall - 12);
      if (move > 1) window.scrollBy({ top: move, behavior: "instant" as ScrollBehavior });
    };
    const fit = () => {
      const focused = typing();
      if (!focused) return;
      // On an iPhone the room is the keyboard's whole height however Safari has panned (offsetTop): a room that
      // changed with the pan made the page and Safari chase each other (seen on an iPhone simulator, 25 Nov 2026).
      const up = view.height < window.innerHeight * 0.8;
      const covered = ios ? (up ? window.innerHeight - view.height : window.innerHeight - seen()) : Math.max(0, window.innerHeight - (view.offsetTop + view.height));
      if (ios && up) {
        try {
          localStorage.setItem(KB_VIEW_KEY, String(Math.round(view.height)));
        } catch {
          /* Storage refused: the guess serves next time. */
        }
      }
      root.style.setProperty("--kb-pad", `${Math.round(covered)}px`);
      root.classList.toggle("kb-open", covered > 0 || ios);
      if (ios && !up) return;   // the keyboard is not up yet: prepare() has placed the bar
      const top = off() + 8;
      const bottom = off() + view.height - 12;
      const rect = box.getBoundingClientRect();
      let move = 0;
      if (rect.height <= bottom - top) {
        if (rect.bottom > bottom) move = rect.bottom - bottom;
        else if (rect.top < top) move = rect.top - top;
      } else {
        // Taller than what is visible: keep the focused field in sight.
        const own = focused.getBoundingClientRect();
        if (own.bottom > bottom) move = own.bottom - bottom;
        else if (own.top < top) move = own.top - top;
      }
      // A glide, not a jump (owner, 25 Nov 2026: "it's not smooth"); reduced motion keeps the jump.
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (Math.abs(move) > 1) window.scrollBy({ top: move, behavior: calm ? ("instant" as ScrollBehavior) : "smooth" });
    };
    // One fit, after the visible part stops changing (or SETTLE_MAX_MS at most), never one per event.
    let wait = 0;
    let first = 0;
    const settle = () => {
      if (!typing()) return;
      const now = performance.now();
      if (!wait) first = now;
      window.clearTimeout(wait);
      const left = Math.max(0, Math.min(SETTLE_MS, SETTLE_MAX_MS - (now - first)));
      wait = window.setTimeout(() => {
        wait = 0;
        fit();
      }, left);
    };
    const leave = (event: FocusEvent) => {
      if (event.relatedTarget instanceof Node && box.contains(event.relatedTarget)) return;
      root.classList.remove("kb-open");
    };
    // The bar grows when "Replying to" comes in: before the keyboard is up, place it again at once; after, settle.
    const grow = new ResizeObserver(() => {
      prepare();
      settle();
    });
    grow.observe(box);
    view.addEventListener("resize", settle);
    view.addEventListener("scroll", settle);
    const enter = () => {
      prepare();
      settle();
    };
    box.addEventListener("focusin", enter);
    box.addEventListener("focusout", leave);
    return () => {
      window.clearTimeout(wait);
      grow.disconnect();
      view.removeEventListener("resize", settle);
      view.removeEventListener("scroll", settle);
      box.removeEventListener("focusin", enter);
      box.removeEventListener("focusout", leave);
    };
  }, [bar, field]);
}
