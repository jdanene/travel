import { useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "../../../components/Icon";
import { PhotoField } from "../../../components/PhotoField";
import type { PlaceKind } from "../../../types/trip";
import { NOTE_MAX, PLACE_KINDS, PLACE_NAME_MAX, PLACE_TAG_MAX, kindOfWord } from "../lib/places";

interface AddPlaceFormProps {
  /** The name of the place picked in the search; empty after a tap on the map. */
  initialName: string;
  /** What the map's search found it as ("Waterfall", "Food"), picked at the start; absent picks nothing. */
  initialWhat?: string;
  /** The tags the trip's places already carry, offered after the trip's own kinds. */
  tags: string[];
  /** Saves the place; the map shows the pin at once. */
  onAdd: (place: { name: string; kind: PlaceKind; tag?: string; link?: string; description?: string; photo?: string }) => void;
}

/**
 * Add to map, once the pin is down: the name, what it is as chips, an
 * optional note (200 characters; "Note (optional)", the owner's word for it, 1 Dec 2026), an optional photo and an optional link, under the map so the friend can still drag the pin. In
 * the pattern of the Add a link sheet's fields.
 *
 * Inputs: the name the search filled in, and what adding does.
 * "What is it?" holds Event, Food, Beach and Activity, then every tag the
 * trip's places carry, then "+" (heard as "New tag"), as the Events tags
 * do (owner, 1 Dec 2026: "remove other give the option to create a tag"):
 * "+" opens "New tag" and "Add" under the chips, and the new tag is picked
 * at once. One chip is picked at a time; a second tap on it unpicks it.
 * Output: the fields and "Add". "Add" waits for a name only; a place with nothing picked has no word on its card. Text in
 * the link field that is not an https link gets "Paste a link that starts
 * with https://" and no save.
 * Examples (checked on the emulator at 375 px and 1650 px):
 *   picked "Single Fin", Food, no link → "Add" saves it
 *   link "tiktok.com/@x"               → "Paste a link that starts with https://"
 */
export function AddPlaceForm({ initialName, initialWhat, tags, onAdd }: AddPlaceFormProps) {
  const [name, setName] = useState(initialName);
  const [what, setWhat] = useState<string | null>(initialWhat?.trim() || null);
  const [link, setLink] = useState("");
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);

  const cleanLink = link.trim();
  const badLink = cleanLink !== "" && !/^https:\/\/\S+$/.test(cleanLink);
  const ready = name.trim() !== "" && !badLink;

  const add = () => {
    if (!ready) return;
    const about = description.trim().slice(0, NOTE_MAX);
    onAdd({
      name: name.trim().slice(0, PLACE_NAME_MAX),
      // A place may be anything (owner, 1 Dec 2026: "a gym, healers, etc."): a tag the friend made is stored with "other".
      ...(what ? kindOfWord(what) : { kind: "other" as const }),
      ...(cleanLink ? { link: cleanLink.slice(0, 500) } : {}),
      ...(about ? { description: about } : {}),
      ...(photo ? { photo } : {}),
    });
  };

  return (
    <div className="place-form">
      <label className="field">
        <small>Name</small>
        <input value={name} onChange={(event) => setName(event.target.value)} maxLength={PLACE_NAME_MAX} autoComplete="off" required />
      </label>
      <p className="map-field-label" id="place-kind">
        What is it? (optional)
      </p>
      <WhatChips what={what} tags={tags} onPick={setWhat} />
      <label className="field">
        <small>Note (optional)</small>
        <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={NOTE_MAX} rows={2} />
      </label>
      <PhotoField photo={photo} onChange={setPhoto} shape="place" />
      <label className="field">
        <small>Link (optional)</small>
        <input value={link} onChange={(event) => setLink(event.target.value)} inputMode="url" autoComplete="off" />
      </label>
      {badLink && (
        <p className="field-error" role="alert">
          Paste a link that starts with https://
        </p>
      )}
      <button type="button" className="btn" style={{ marginTop: 14 }} disabled={!ready} onClick={add}>
        Add
      </button>
    </div>
  );
}

/**
 * "What is it?": the trip's own kinds, its places' tags, the picked word if
 * it is new, then "+", which opens a field for a new tag. A word is shown
 * once whatever its case.
 *
 * Inputs: the picked word (or null), the trip's tags, and what a pick does.
 * Output: the chips and, while open, the field. Its refusals: "Type a name."
 * Examples (checked on the emulator at 390 px):
 *   tags ["Waterfall"] → Event, Food, Beach, Activity, Waterfall, +
 *   "+", type "Gym", Add → a "Gym" chip, picked
 */
function WhatChips({ what, tags, onPick }: { what: string | null; tags: string[]; onPick: (word: string | null) => void }) {
  const [making, setMaking] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (making) field.current?.focus();
  }, [making]);
  const words: string[] = [];
  for (const word of [...PLACE_KINDS.map((entry) => entry.word), ...tags, ...(what ? [what] : [])]) {
    if (!words.some((known) => known.toLowerCase() === word.toLowerCase())) words.push(word);
  }
  const close = () => {
    setMaking(false);
    setDraft("");
    setError(null);
  };
  const make = (event: FormEvent) => {
    event.preventDefault();
    const word = draft.trim();
    if (!word) return setError("Type a name.");
    onPick(words.find((known) => known.toLowerCase() === word.toLowerCase()) ?? word);
    close();
  };
  return (
    <>
      <div className="pills place-what" role="group" aria-labelledby="place-kind">
        {words.map((word) => {
          const on = what?.toLowerCase() === word.toLowerCase();
          return (
            <button key={word.toLowerCase()} type="button" className="pill" aria-pressed={on} onClick={() => onPick(on ? null : word)}>
              {word}
            </button>
          );
        })}
        <button type="button" className="pill tag-make" aria-label="New tag" aria-expanded={making} onClick={() => (making ? close() : setMaking(true))}>
          <Icon name="plus" size={16} />
        </button>
      </div>
      {making && (
        <form className="place-tag-new" onSubmit={make} noValidate>
          <label className="field">
            <small>New tag</small>
            <input
              ref={field}
              value={draft}
              maxLength={PLACE_TAG_MAX}
              autoComplete="off"
              aria-invalid={error !== null}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                // Escape closes the field, not the full-screen map around it.
                event.preventDefault();
                event.stopPropagation();
                close();
              }}
            />
          </label>
          <button type="submit" className="btn place-tag-add">
            Add
          </button>
        </form>
      )}
      {making && error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
