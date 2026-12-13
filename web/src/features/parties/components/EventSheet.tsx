import { useEffect, useState } from "react";
import { failureWords } from "../../../components/noticeWords";
import type { WriteResult } from "../../../lib/db";
import { eventsLink } from "../../../lib/share";
import type { MemberId, Trip } from "../../../types/trip";
import { editShow, removeShow, setIn, setShowTag, type PartyDraft } from "../api/parties";
import { placeOf, showPlace, type MapPlace } from "../lib/detail";
import { adderName, whoIsIn } from "../lib/going";
import type { ListedShow } from "../lib/shows";
import { tripTags } from "../lib/tags";
import { AddPartySheet, addSheetChoices } from "./AddPartySheet";
import { ShowSheet } from "./ShowSheet";

interface EventSheetProps {
  tripId: string;
  trip: Trip;
  /** This device's member; null on the shared events page, where nothing writes. */
  memberId: MemberId | null;
  isOrganizer: boolean;
  /** The event whose sheet is up, or null; the host keeps it. */
  showId: string | null;
  onShow: (id: string | null) => void;
  /** Opens the Map on the event's venue; absent where there is no map. */
  onSeeMap?: (place: MapPlace) => void;
  /** Says what went wrong, for the host to show as one notice: a refused or failed write, or "This event was removed."; null clears it. */
  onProblem: (words: string | null) => void;
  /** After an edit is saved: the destination the event now lists under, so the Events list can keep it in sight. */
  onSaved?: (destination: string) => void;
}

/**
 * One event's show sheet with all it does, wherever it opens: from a row
 * in Events, or over the Feed from a line about the event (exception 70),
 * so both places run one copy. It is the ShowSheet with "I'm in", the
 * tags, "Share", the place row that opens the Map, and for the adder or an
 * organizer "Edit", which puts the edit sheet (AddPartySheet) in its
 * place; Cancel or Save brings the show sheet back, and "Remove" closes
 * both. It changes nothing else on the page: the host decides what is
 * under it, and closing it leaves that as it was.
 *
 * Inputs: the trip id and the trip from the one listener, this device's
 * member and organizer mark, the open event's id and how to change it, and
 * what the place row, a problem and a saved edit do.
 * Output: the two sheets; nothing shows while no event is open. An event
 * removed while its sheet is open (by its adder elsewhere, or under an open
 * edit sheet) closes the sheet and reports "This event was removed." A
 * refused or failed edit or remove reports the reason; the listener
 * already put the data back. An id that names no event opens nothing.
 * Examples (checked on the emulator at 390 px and 1650 px):
 *   tap "Peggy Gou" in Events                → its sheet over Events, as before
 *   tap "New event found: Peggy Gou …" in the Feed → the same sheet over the Feed; a tap outside closes it and the Feed is where it was
 *   an event you added, "Edit", then Cancel  → the edit sheet, then the show sheet again
 *   its adder removes it on another phone    → the sheet closes; "This event was removed."
 */
export function EventSheet({ tripId, trip, memberId, isOrganizer, showId, onShow, onSeeMap, onProblem, onSaved }: EventSheetProps) {
  // The event whose edit sheet is open; closing or saving it brings that event's sheet back.
  const [editId, setEditId] = useState<string | null>(null);
  const shows = trip.parties?.shows ?? {};
  const opened: ListedShow | undefined = showId && shows[showId] ? { ...shows[showId], id: showId } : undefined;
  const editing = editId ? shows[editId] : undefined;
  const tags = tripTags(trip);
  const where = opened ? showPlace(opened, trip) : null;
  // The map pins every venue with an event this season, whatever the filter (app/lib/pins.ts), so an event's venue is on it.
  const place = opened ? placeOf(opened, trip.places) : null;
  const mayEdit = opened !== undefined && (isOrganizer || (memberId !== null && opened.addedBy === memberId));

  // An event removed by its adder while its sheet is open: close the sheet and say why.
  useEffect(() => {
    if (showId && !shows[showId]) {
      onShow(null);
      onProblem("This event was removed.");
    }
  }, [showId, shows]);

  const run = (pending: Promise<WriteResult>) => {
    onProblem(null);
    void pending.then((result) => {
      if (!result.ok) onProblem(failureWords(result.reason, "Only the friend who added it, or the organizer, can change it."));
    });
  };
  const backToSheet = () => {
    if (editId) onShow(editId);
    setEditId(null);
  };

  return (
    <>
      <ShowSheet
        show={opened}
        where={where?.where ?? ""}
        venueLine={where?.line}
        venuePhoto={where?.photoUrl}
        going={opened ? whoIsIn(trip, opened.id, memberId) : []}
        you={memberId}
        addedByName={opened ? adderName(trip, opened, memberId) : undefined}
        onIn={(isIn) => (opened && memberId ? setIn(tripId, opened.id, shows[opened.id], memberId, isIn) : Promise.resolve({ ok: true as const }))}
        onSeeMap={
          onSeeMap && place
            ? () => {
                onShow(null);
                onSeeMap(place);
              }
            : undefined
        }
        tags={opened ? [...(tags.byShow[opened.id] ?? [])] : []}
        tagNames={tags.names}
        onTag={memberId && opened ? (tag, on) => setShowTag(tripId, opened.id, tag, on) : undefined}
        share={memberId && opened ? { url: eventsLink(window.location.origin, tripId, opened.id), text: `${opened.artist} · ${trip.info?.name ?? ""}` } : undefined}
        onEdit={
          mayEdit
            ? () => {
                // One sheet at a time: this one closes and the edit sheet opens in its place.
                onShow(null);
                setEditId(opened.id);
              }
            : undefined
        }
        onClose={() => onShow(null)}
      />
      <AddPartySheet
        open={editing !== undefined}
        editing={editing}
        {...addSheetChoices(trip, memberId)}
        onClose={backToSheet}
        onSave={(draft: PartyDraft) => {
          if (!memberId || !editId || !editing) return;
          onSaved?.(draft.destination);
          backToSheet();
          run(editShow(tripId, trip, editId, editing, draft, memberId));
        }}
        onRemove={() => {
          if (!editId || !editing) return;
          setEditId(null);
          run(removeShow(tripId, editId, editing));
        }}
      />
    </>
  );
}
