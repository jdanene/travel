import { useState } from "react";
import { Icon } from "../../../components/Icon";
import { SITE_NAME, VideoPlayer } from "../../../components/VideoPlayer";
import { readMessage, type Video } from "../../../lib/players";
import type { Pin } from "../../../types/pin";
import { NOTE_MAX } from "../lib/places";

interface PinCardProps {
  pin: Pin;
  /** Opens what a stay or venue pin stands for: Stay, or Events. */
  onOpen: (pin: Pin) => void;
  /** Removes a friend's place; absent for anyone who may not. */
  onRemove?: () => void;
  /** Saves a friend's place's note ("" takes it off); absent for anyone who may not change it. */
  onNote?: (note: string) => void;
}

/**
 * The open card of the map (20/10): what the tapped pin is, and the way on.
 *
 * A club: its name, its line, then who plays there this season, each night
 * with its date (owner, 1 Dec 2026: "easily see what events are at the
 * club"), and "See in Events". A stay: its name, its area, its nights
 * ("for what days"), "Open listing" when it has an https link, and "See in
 * Stay". A friend's place: its photo, name, note, "Food · added by KA", its
 * link and, for the friend who added it or an organizer, "Remove". When the
 * link is an Instagram or TikTok post, "Play Instagram video" opens the
 * site's player in the card and starts it where the browser allows (owner,
 * 1 Dec 2026: "if u click the link ike insta or twitter it expands auto
 * plays if its another type of link it allows u to go to it"); "Open link"
 * stays for every link. They
 * change the note by tapping it (or "Add a note"), and it saves when they
 * leave the field. Only the buttons and links act: the dates and names are
 * plain words.
 *
 * Inputs: the pin, what the way on does, and the remove and note actions when allowed.
 * Output: one card.
 * Examples (checked at 390 px and 1650 px):
 *   Savaya       → "Savaya", "Club on the cliffs · next show Sat 30 Jan", "Sat 30 Jan  Hugel", …, "See in Events"
 *   a club with nothing announced → its name, its line, "See in Events"
 *   Cliffside villa → "Uluwatu · sleeps 8", "Mon 15 – Sun 21 Feb · 6 nights", "See in Stay", "Open listing"
 *   "Sunset bar", for KA who added it → its note as a button; a tap, new words, a tap elsewhere → the new note on every phone
 */
export function PinCard({ pin, onOpen, onRemove, onNote }: PinCardProps) {
  if (pin.kind === "place") {
    // An Instagram or TikTok link plays here; any other link only opens.
    const video = pin.link ? readMessage(pin.link).video : null;
    return (
      <article className="pin-card" aria-label={pin.name}>
        {pin.photo && <img className="pin-photo" src={pin.photo} alt="" />}
        <span className="h2" style={{ display: "block" }}>
          {pin.name}
        </span>
        {onNote ? <Note key={`note-${pin.id}`} note={pin.description ?? ""} onSave={onNote} /> : pin.description && <span className="pin-about">{pin.description}</span>}
        <span className="sub">{pin.line}</span>
        {video && <PlaceVideo key={`video-${pin.id}`} video={video} />}
        {(pin.link || onRemove) && (
          <span className="pin-acts">
            {pin.link && (
              <a href={pin.link} target="_blank" rel="noopener noreferrer">
                Open link
              </a>
            )}
            {onRemove && (
              <button type="button" className="remove" onClick={onRemove} aria-label={`Remove ${pin.name}`}>
                Remove
              </button>
            )}
          </span>
        )}
      </article>
    );
  }
  return (
    <article className="pin-card" aria-label={pin.name}>
      <span className="h2" style={{ display: "block" }}>
        {pin.name}
      </span>
      {pin.line && <span className="sub">{pin.line}</span>}
      {pin.when && <span className="pin-when">{pin.when}</span>}
      {pin.events && pin.events.length > 0 && (
        <ul className="pin-events" aria-label="Who is playing">
          {pin.events.map((event) => (
            <li key={event.id}>
              <span>{event.when}</span>
              {event.name}
            </li>
          ))}
        </ul>
      )}
      <span className="pin-ways">
        <button type="button" className="pin-go" onClick={() => onOpen(pin)}>
          {pin.kind === "stay" ? "See in Stay" : "See in Events"}
          <Icon name="chev" size={16} />
        </button>
        {pin.link && (
          <a className="pin-go" href={pin.link} target="_blank" rel="noopener noreferrer">
            Open listing
            <Icon name="out" size={16} />
          </a>
        )}
      </span>
    </article>
  );
}

/**
 * A place's Instagram or TikTok link, played in the card: one button, then
 * the shared player in its place. A TikTok starts by itself once loaded
 * where the browser allows; an Instagram post shows its own play button,
 * since its player takes no command.
 *
 * Inputs: the video read from the place's link.
 * Output: the button, or the player.
 * Examples (checked on the emulator at 390 px): a reel's link → "Play Instagram video"; a tap → the reel's player in the card
 */
function PlaceVideo({ video }: { video: Video }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" className="pin-go pin-play" onClick={() => setOpen(true)}>
        <svg className="i" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
          <path d="M8 5.5v13l10.5-6.5z" />
        </svg>
        Play {SITE_NAME[video.site]} video
      </button>
    );
  }
  return (
    <div className="vp-light pin-video">
      <VideoPlayer video={video} autoPlay />
    </div>
  );
}

/**
 * A place's note, changed in place: the note (or "Add a note") is a button;
 * a tap turns it into the field with the words in it. Leaving the field
 * saves; Escape puts the old words back.
 *
 * Inputs: the note as saved, and what saving does.
 * Output: the button, or the field.
 * Examples (checked on the emulator): "Go at sunset", tap, add " for the view", tap the map → "Go at sunset for the view"
 */
function Note({ note, onSave }: { note: string; onSave: (note: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) {
    return (
      <button type="button" className={`pin-note${note ? "" : " none"}`} onClick={() => setDraft(note)} aria-label={note ? `Note: ${note}. Change it` : "Add a note"}>
        {note || "Add a note"}
      </button>
    );
  }
  const done = (save: boolean) => {
    if (save && draft.trim() !== note) onSave(draft);
    setDraft(null);
  };
  return (
    <textarea
      className="pin-note-field"
      aria-label="Note"
      value={draft}
      maxLength={NOTE_MAX}
      rows={2}
      autoFocus
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => done(true)}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // Escape belongs to the note here, not to the full-screen map around it.
        event.preventDefault();
        event.stopPropagation();
        done(false);
      }}
    />
  );
}
