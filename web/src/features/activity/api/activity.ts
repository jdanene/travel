import { newActivityId } from "../../../lib/activity";
import { write, type WriteResult } from "../../../lib/db";
import * as paths from "../../../lib/paths";
import type { ActivityEntry, ActivityReply, MediaItem, MemberId, PictureRef } from "../../../types/trip";
import type { Draft } from "../lib/lines";

/** A picture ready to post: its new id (lib/media.ts, newMediaId), its data URL and its size (lib/makePhoto.ts). */
export interface Picture {
  id: string;
  url: string;
  width: number;
  height: number;
}

/**
 * Posts a message or a poll to the Activity list under the friend's own
 * member, with its pictures (design exception 68). The caller makes the id
 * first (newActivityId), so it can mark the line "Sending…" while the write
 * waits; the listener draws the line at once, before the server answers.
 *
 * The pictures go to media/{tripId} in the same write as the line, so the
 * two land together or not at all: no phone ever sees a line whose
 * pictures are missing, and a refused post leaves no picture behind.
 *
 * Inputs: the trip, the new id, the member, a draft that readyDraft()
 * accepted (or empty words, when there are pictures), and 0 to 4 pictures.
 * Output: the write result; "refused" when this device has not joined.
 * Examples (checked on the emulator with two browser profiles):
 *   RB posts "Anyone flying from London?" → the line shows at once on RB's phone, a moment later on KA's
 *   RB posts a poll with Villa and Hotel  → "RB asked" with both options, no votes
 *   RB posts two photos and "Day one"     → activity/{id} with media [{ id, w, h }, …] and media/{trip}/{each id}, one write
 */
export function post(tripId: string, id: string, memberId: MemberId, draft: Draft, pictures: Picture[] = []): Promise<WriteResult> {
  const at = Date.now();
  const entry: ActivityEntry = draft.options
    ? { kind: "poll", by: memberId, at, text: draft.text, options: draft.options }
    : { kind: "post", by: memberId, at, ...(draft.text ? { text: draft.text } : {}) };
  const changes: Record<string, unknown> = {};
  if (pictures.length > 0) {
    entry.media = pictureRefs(pictures);
    for (const picture of pictures) changes[paths.mediaItem(tripId, picture.id)] = { by: memberId, at, data: picture.url } satisfies MediaItem;
  }
  changes[paths.activityEntry(tripId, id)] = entry;
  return write(changes);
}

/**
 * Sets the member's vote on a poll; a new vote replaces the old one.
 * Inputs: the trip, the poll's id, the member, the option's index.
 * Output: the write result.
 * Examples (checked on the emulator): KA taps "Hotel" after "Villa" → activityVotes/<poll>/ka = 1; the counts move on every phone
 */
export function vote(tripId: string, id: string, memberId: MemberId, index: number): Promise<WriteResult> {
  return write({ [paths.activityVote(tripId, id, memberId)]: index });
}

/**
 * What a line stores of its pictures: each one's id and size, and whether it is a GIF.
 * Inputs: the pictures as picked. Output: the line's media list, in the same order.
 * Examples (checked on the emulator): a 1280 x 960 photo and a GIF → [{ id, w: 1280, h: 960 }, { id, w: 240, h: 180, gif: true }]
 */
export function pictureRefs(pictures: Picture[]): PictureRef[] {
  return pictures.map((picture) => ({ id: picture.id, w: picture.width, h: picture.height, ...(picture.url.startsWith("data:image/gif") ? { gif: true as const } : {}) }));
}

/**
 * Changes a poll's words: its question and its options, in one write with
 * the time of the edit, the editor, and the poll's revision one higher than
 * the one the editor read (owner, 1 Dec 2026: "edit the text in polls";
 * 3 Dec 2026: "allow anyone to change the poll"). Any member may. The
 * options keep their number and order, so every vote stays on its option.
 * When someone saved after the editor read the poll, the revision has moved
 * on and the rules refuse this write, so their words are not overwritten.
 *
 * Inputs: the trip, the poll's id, the editor's member, the poll as the
 * editor read it, and words that checkPoll() accepted, with as many options
 * as the poll has.
 * Output: the write result; "refused" for a device that has not joined, a
 * poll that is gone, or a poll someone changed after the editor read it.
 * Examples (checked on the emulator with two profiles):
 *   KA turns RB's "Hotel" into "Hostel"   → the new word on every phone, with its votes; rev 1, editedBy "ka"
 *   KA and MB save from the same words    → KA's lands; MB's is "refused"
 */
export function editPoll(tripId: string, id: string, memberId: MemberId, read: ActivityEntry, words: Required<Draft>): Promise<WriteResult> {
  return write({
    [paths.pollField(tripId, id, "text")]: words.text,
    [paths.pollField(tripId, id, "options")]: words.options,
    [paths.pollField(tripId, id, "edited")]: Date.now(),
    [paths.pollField(tripId, id, "editedBy")]: memberId,
    [paths.pollField(tripId, id, "rev")]: (read.rev ?? 0) + 1,
  });
}

/**
 * Adds a reply under any feed line (a message, a poll or an automatic update), under the member's own name:
 * words, or a GIF or sticker from KLIPY.
 * Inputs: the trip, the line's id, the member, and the reply: its text (1 to 1,000 characters, trimmed),
 * or a picture on KLIPY's host with its size.
 * Output: the write result; "refused" for a picture off KLIPY's host or a line that is gone.
 * Examples (checked on the emulator with two profiles):
 *   KA replies "Me!" under RB's post        → "1 reply" under it on every phone
 *   KA picks the "hello" GIF in reply mode → the GIF in that line's thread
 */
export function reply(tripId: string, id: string, memberId: MemberId, said: string | { url: string; width: number; height: number }): Promise<WriteResult> {
  const entry: ActivityReply =
    typeof said === "string" ? { by: memberId, at: Date.now(), text: said } : { by: memberId, at: Date.now(), gif: said.url, gifW: said.width, gifH: said.height };
  return write({ [paths.activityReply(tripId, id, newActivityId(tripId))]: entry });
}

/**
 * Deletes one reply for everyone. Its author may, and so may an organizer.
 * Inputs: the trip, the line the reply is under, and the reply's id.
 * Output: the write result; "refused" for anyone else.
 * Examples (checked on the emulator): KA deletes its "Welcome" under AA's "joined" → the reply goes; the line and its other replies stay
 */
export function removeReply(tripId: string, id: string, replyId: string): Promise<WriteResult> {
  return write({ [paths.activityReply(tripId, id, replyId)]: null });
}

/**
 * Deletes a post or a poll for everyone, with its votes, replies, emoji and
 * pictures, in one write. The author may, and so may an organizer.
 * Inputs: the trip, the post's id, and the post as read (for its pictures; an automatic line has none).
 * Output: the write result; "refused" for anyone else.
 * Examples (checked on the emulator):
 *   RB deletes its own poll           → the poll and its votes go on every phone
 *   KA deletes its post of two photos → the line and media/{trip}/{both ids} go
 */
export function remove(tripId: string, id: string, entry?: ActivityEntry): Promise<WriteResult> {
  const changes: Record<string, null> = { [paths.activityEntry(tripId, id)]: null, [paths.activityVotes(tripId, id)]: null, [paths.activityReplies(tripId, id)]: null, [paths.activityReactions(tripId, id)]: null };
  for (const picture of entry?.media ?? []) changes[paths.mediaItem(tripId, picture.id)] = null;
  return write(changes);
}

/**
 * Posts a GIF or a sticker from KLIPY as a message of its own, as Discord
 * does: the picture's address on KLIPY's host (loaded from there, as its
 * terms ask) and its size, so the feed keeps its place before it loads.
 *
 * Inputs: the trip, the new id, the member, and the picture (url, width, height).
 * Output: the write result; "refused" for an address off KLIPY's host.
 * Examples (checked on the emulator): RB taps the "hello" GIF → "RB" with the GIF under it on every phone
 */
export function postGif(tripId: string, id: string, memberId: MemberId, gif: { url: string; width: number; height: number }): Promise<WriteResult> {
  const entry: ActivityEntry = { kind: "post", by: memberId, at: Date.now(), gif: gif.url, gifW: gif.width, gifH: gif.height };
  return write({ [paths.activityEntry(tripId, id)]: entry });
}

/**
 * Adds one emoji to a Feed line, or takes it off. As on Discord a member
 * may add several different emoji to one line; each is its own key.
 * Inputs: the trip, the line's id, the member, the emoji's key (reactions.ts), and on or off.
 * Output: the write result.
 * Examples (checked on the emulator): KA picks 🔥 on RB's post → "🔥 1" under it on every phone; KA taps the pill again → gone
 */
export function react(tripId: string, id: string, memberId: MemberId, key: string, on: boolean): Promise<WriteResult> {
  return write({ [paths.activityReaction(tripId, id, memberId, key)]: on ? Date.now() : null });
}
