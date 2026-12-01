import { activityLine, forgetLines } from "../../../lib/activity";
import { write, type WriteResult } from "../../../lib/db";
import * as paths from "../../../lib/paths";
import type { CustomPlace } from "../../../types/trip";
import { NOTE_MAX } from "../lib/places";

/**
 * Puts a friend's place on the map for everyone, with its Activity line in
 * the same write. Each place gets its own
 * id, so two friends who add the same name at once get two pins.
 * Inputs: the trip, a new place id (newPlaceId() in lib/ids.ts), and the place.
 * Output: the write result; "refused" when the device has no member.
 * Examples (checked on the emulator): KA adds "Sunset bar", Food, in Canggu → a pin on every phone
 */
export function addPlace(tripId: string, id: string, place: CustomPlace): Promise<WriteResult> {
  const line = activityLine(tripId, { kind: "place-added", by: place.addedBy, text: place.name, ref: id });
  return write({ [paths.customPlace(tripId, id)]: place, ...line });
}

/**
 * Changes the note on a friend's place, for everyone (owner, 1 Dec 2026:
 * "add little notes to them on the map"). The friend who added it may, and
 * so may an organizer; nothing else about the place changes.
 * Inputs: the trip, the place id, and the note; "" takes the note off.
 * Output: the write result; "refused" for anyone else.
 * Examples (the write is tested in the rules tests): KA sets "Go at sunset" on her own place → every phone shows it
 */
export function notePlace(tripId: string, id: string, note: string): Promise<WriteResult> {
  return write({ [`${paths.customPlace(tripId, id)}/description`]: note.trim().slice(0, NOTE_MAX) || null });
}

/**
 * Takes a friend's place off the map for everyone. The friend who added it
 * may, and so may an organizer.
 * Inputs: the trip and the place id.
 * Output: the write result.
 * Examples (checked on the emulator): "Remove" on your own place → its pin goes on every phone
 */
export async function removePlace(tripId: string, id: string): Promise<WriteResult> {
  const result = await write({ [paths.customPlace(tripId, id)]: null });
  if (result.ok) void forgetLines(tripId, id, ["place-added"]);
  return result;
}

