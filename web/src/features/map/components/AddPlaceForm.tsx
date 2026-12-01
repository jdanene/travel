import { useState } from "react";
import { PhotoField } from "../../../components/PhotoField";
import type { PlaceKind } from "../../../types/trip";
import { NOTE_MAX, PLACE_KINDS, PLACE_NAME_MAX } from "../lib/places";

interface AddPlaceFormProps {
  /** The name of the place picked in the search; empty after a tap on the map. */
  initialName: string;
  /** Saves the place; the map shows the pin at once. */
  onAdd: (place: { name: string; kind: PlaceKind; link?: string; description?: string; photo?: string }) => void;
}

/**
 * Add to map, once the pin is down: the name, what it is as chips, an
 * optional note (200 characters; "Note (optional)", the owner's word for it, 1 Dec 2026), an optional photo and an optional link, under the map so the friend can still drag the pin. In
 * the pattern of the Add a link sheet's fields.
 *
 * Inputs: the name the search filled in, and what adding does.
 * Output: the fields and "Add". "Add" waits for a name only; a place with no kind picked is saved as "Other". Text in
 * the link field that is not an https link gets "Paste a link that starts
 * with https://" and no save.
 * Examples (checked on the emulator at 375 px and 1650 px):
 *   picked "Single Fin", Food, no link → "Add" saves it
 *   link "tiktok.com/@x"               → "Paste a link that starts with https://"
 */
export function AddPlaceForm({ initialName, onAdd }: AddPlaceFormProps) {
  const [name, setName] = useState(initialName);
  const [kind, setKind] = useState<PlaceKind | null>(null);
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
      // A place may be anything (owner, 1 Dec 2026: "a gym, healers, etc."): with no kind picked it is "Other".
      kind: kind ?? "other",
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
      <div className="pills" role="group" aria-labelledby="place-kind" style={{ margin: "0 0 14px" }}>
        {PLACE_KINDS.map((entry) => (
          <button key={entry.kind} type="button" className="pill" aria-pressed={entry.kind === kind} onClick={() => setKind(entry.kind)}>
            {entry.word}
          </button>
        ))}
      </div>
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
