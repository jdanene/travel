/**
 * The shape of one trip in the Realtime Database: /trips/{tripId}.
 * Section 4 of docs/trip-app/plan.md is the contract; database.rules.json
 * enforces it. Every branch is optional, because a half-written trip must
 * still load (edge case 9): each block shows its empty state instead.
 *
 * Maps keyed by id are plain records, because that is how the database
 * returns them.
 */

export type MemberId = string;
export type Uid = string;
export type DestinationId = string;

/** A member's reply to the invitation: "I'm in", "Maybe", "Can't make it". */
export type Reply = "in" | "maybe" | "out";

/** A member's answer to one date option. */
export type Answer = "yes" | "maybe" | "no";

export interface TripInfo {
  name: string;
  /** The name in the link preview, set by an organizer (the "Invite" sheet); absent means DEFAULT_INVITE_TITLE (lib/invite.ts). */
  inviteTitle?: string;
  /** The line under the name on the invitation (screen 1). */
  summary?: string;
  note?: string;
  noteBy?: string;
  season: { from: string; to: string };
  /** The day every date option includes: the Full Moon Party, 2027-02-22. */
  anchor: { name: string; date: string };
  /** Each destination with its centre on the map and its country ("Indonesia"); the country may be missing on an older trip. */
  destinations: Record<DestinationId, { name: string; country?: string; lat?: number; lng?: number }>;
}

export interface Member {
  name: string;
  reply: Reply;
  at: number;
  /** The member's own photo: a 160 px JPEG data URL; absent means initials. */
  photo?: string;
  /** The megaphone guide: how many app opens have shown it, and "Never show again" (design exception 74); absent means none yet. */
  megaphoneTip?: { opens: number; never?: true };
}

export interface Crew {
  expected?: Record<MemberId, string>;
  members?: Record<MemberId, Member>;
  devices?: Record<Uid, MemberId>;
  organizers?: Record<Uid, true>;
}

/** A settled choice: what was picked, by which member, and when. */
export interface Confirmation {
  by: MemberId;
  at: number;
}

/** One range of days the crew votes on. The organizer's starting options have no adder. */
export interface DateOption {
  from: string;
  to: string;
  /** The member who added it with "Add dates". */
  addedBy?: MemberId;
  at?: number;
}

export interface Dates {
  options?: Record<string, DateOption>;
  answers?: Record<string, Record<MemberId, Answer>>;
  /** replaces: the `at` of the confirm this one took the place of, from "Change the dates" (exception 61). */
  confirmed?: Confirmation & { optionId: string; replaces?: number };
  /** The plan an organizer typed under the confirmed dates (exception 67); kept while the crew votes again. */
  itinerary?: Itinerary;
}

/** The itinerary as typed: up to 1000 characters of words, one line per line, with their styles' tags (lib/marks.ts) 1 to 2000 in all; by is the organizer's member. */
export interface Itinerary {
  text: string;
  by: MemberId;
  at: number;
}

export interface StayOption {
  /** Set when the city is one of the trip's destinations; a place in any other city has none. */
  destination?: DestinationId;
  /** The city the friend gave (owner, 24 Nov 2026: any city); older places have only a destination. */
  city?: string;
  /** The nights the friend has in mind, as days (YYYY-MM-DD); optional. */
  from?: string;
  to?: string;
  url: string;
  name: string;
  area: string;
  sleeps?: number;
  /** How many the friend means to book for: from the Airbnb link they pasted, or typed (1 to 50). */
  guests?: number;
  /** The total for the whole stay in whole US dollars (1 to 1,000,000), as the friend typed it; no site's page gives it (design exception 62). */
  price?: number;
  /** What the listing's page states (design exception 62); each is absent when the page did not say it plainly. */
  bedrooms?: number;
  beds?: number;
  /** In halves: 1.5 is one full bath and a shared or half one. */
  baths?: number;
  /** Stars, 0 to 5, as the listing shows them. */
  rating?: number;
  reviewCount?: number;
  /** Airbnb shows "New" in place of a rating. */
  isNew?: true;
  photoUrl?: string;
  /** Up to six of the listing's own pictures, in its order (https://a0.muscache.com/…); photoUrl stays the first picture. */
  photos?: string[];
  /** The price before each change of it, one entry per change (design exception 72); absent when the price never changed. */
  priceWas?: Record<string, PriceWas>;
  addedBy: MemberId;
  at: number;
}

/** One change of a stay's price: the price it replaced (absent when there was none), when, and who changed it. */
export interface PriceWas {
  price?: number;
  at: number;
  by: MemberId;
}

export interface Stay {
  options?: Record<string, StayOption>;
  hearts?: Record<string, Record<MemberId, true>>;
  /** The stays a friend marked "Unavailable" after checking the listing, with who marked it and when (design exception 72). */
  unavailable?: Record<string, { by: MemberId; at: number }>;
  /** The stays an organizer locked in (design exception 65); a bucket of city and nights may hold more than one (design exception 75). */
  locks?: Record<string, Confirmation>;
  /** How many times the locks changed; each lock write sets it one higher, so of two organizers who lock at once the first wins. */
  lockRev?: number;
  /** The confirm of one stay per destination from before exception 65: read as a lock on its stay, and only ever removed. */
  confirmed?: Record<DestinationId, Confirmation & { stayId: string }>;
}

/** A day of the week, as a weekly show stores it. */
export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export interface Show {
  destination: DestinationId;
  venue: string;
  area?: string;
  /** The first night; for a weekly show, its first one in the season. */
  date: string;
  /** Present on a show that repeats every week on this day ("Every Sunday"). */
  weekly?: Weekday;
  artist: string;
  /** One plain line that says what the event is. */
  about?: string;
  link?: string;
  /** The event's own picture (the artist or line-up flyer its club publishes): https, at most 500 characters. */
  photoUrl?: string;
  /** When the night starts, "HH:MM" on the 24-hour clock at the venue, as the club or the friend wrote it (no time zone). */
  startTime?: string;
  /** When it ends, in the same form; often the next morning ("04:00"). Never without startTime. */
  endTime?: string;
  verified: boolean;
  /** "check" is a show the events check found on the club's own page; nobody added it. */
  source: "seed" | "friend" | "check";
  addedBy?: MemberId;
  at: number;
}

export interface LastYearShow {
  destination: DestinationId;
  venue: string;
  date: string;
  artist: string;
}

/** What a removed show was, so the events check also knows it under another name, and a weekly one on its other dates. */
export type RemovedShow = Pick<Show, "destination" | "venue" | "date" | "artist" | "weekly">;

export interface Parties {
  shows?: Record<string, Show>;
  lastYear?: Record<string, LastYearShow>;
  in?: Record<string, Record<MemberId, true>>;
  /** Shows someone removed in the app, by showId: the events check and the seed leave them out. Adding the show again by hand clears its record. */
  removed?: Record<string, RemovedShow>;
  /** When the events check last ran, and the member whose device claimed it. */
  lastCheck?: { at: number; by: MemberId };
  /** Each event's tags: { showId: { tag: true } }; any member adds or removes one. */
  showTags?: Record<string, Record<string, true>>;
}

export interface LinkItem {
  url: string;
  site: "instagram" | "tiktok" | "other";
  destination: DestinationId;
  note?: string;
  title?: string;
  thumbUrl?: string;
  addedBy: MemberId;
  at: number;
}

export interface Links {
  items?: Record<string, LinkItem>;
}

export interface Area {
  name: string;
  destination: DestinationId;
  lat: number;
  lng: number;
}

export interface Venue {
  name: string;
  destination: DestinationId;
  /** Absent when the lineup names no area (Lost Jungle). */
  areaId?: string;
  lat: number;
  lng: number;
  /** A short line under the name on the map card: "Club on the cliffs". */
  line?: string;
  /** false when the venue is not on OpenStreetMap and sits at its area's centre. */
  onMap?: boolean;
  /** true when international DJs play here (data/places.json; design exception 54). With no Big night of its own, it shows under Big nights. A listed event's own `big` decides its tag; this is only the seed's default for a future one without it. */
  big?: boolean;
  /** The venue's picture from its own website (its link-preview image), https only; absent means no picture. */
  photoUrl?: string;
  /** The venue's own website, https only (data/places.json); absent when none could be confirmed. */
  website?: string;
  /** The venue's Instagram profile, https only, as its own website links it; absent when none could be confirmed. */
  instagram?: string;
}

/** What a friend's place on the map is; each has its own pin icon. */
export type PlaceKind = "event" | "food" | "beach" | "activity" | "other";

/** A place a friend put on the map ("Add to map"); everyone sees it. No edits. */
export interface CustomPlace {
  name: string;
  kind: PlaceKind;
  /** The tag the friend gave it when it is none of the trip's own kinds ("Waterfall"), at most 24 characters. */
  tag?: string;
  destination: DestinationId;
  lat: number;
  lng: number;
  link?: string;
  /** At most 200 characters (Add to map, owner, 24 Nov 2026). */
  description?: string;
  /** A 640 px landscape JPEG as a data URL, at most 80 000 characters. */
  photo?: string;
  addedBy: MemberId;
  at: number;
}

export interface Places {
  areas?: Record<string, Area>;
  venues?: Record<string, Venue>;
  /** Friends' places, written from phones (places/custom). */
  custom?: Record<string, CustomPlace>;
  /** Each tag's name: { big: "Big nights" }. */
  tagNames?: Record<string, string>;
}

/**
 * What an activity line says. The automatic kinds are written by the action
 * they describe, in the same write; post and poll are written by a friend.
 * Hearts, date votes, tags and photos write no line (too noisy).
 */
export type ActivityKind =
  | "joined"
  | "reply-changed"
  | "dates-added"
  | "dates-confirmed"
  | "dates-changed"
  | "stay-added"
  | "stay-confirmed"
  | "event-added"
  | "event-in"
  | "link-added"
  | "place-added"
  | "event-found"
  | "post"
  | "poll";

/**
 * One line in the Activity list: trips/{tripId}/activity/{id}, id from
 * push(), so ids sort by time. Only a poll's words are ever edited, by any
 * member; a post or a poll may be deleted by its author or an organizer.
 */
export interface ActivityEntry {
  kind: ActivityKind;
  /** The member who did it; absent only on "event-found" (the daily check). */
  by?: MemberId;
  at: number;
  /**
   * The words of the line, saved when it is written, so a line still reads
   * after its thing is removed: the post, the poll's question, the place's
   * name, "Peggy Gou at Savaya", or the new reply ("in", "maybe", "out").
   */
  text?: string;
  /** The id of the thing the line is about (a stay, a show, a date option…), for its thumbnail. */
  ref?: string;
  /** A poll's 2 to 4 options. Their number and order never change, so a vote (an index) stays on its option. */
  options?: string[];
  /** When a member last changed a poll's words; absent on a poll never edited. */
  edited?: number;
  /** Who last changed a poll's words; absent on a poll never edited, or edited before 3 Dec 2026. */
  editedBy?: MemberId;
  /**
   * How many times a poll's words have changed since 3 Dec 2026. Each edit
   * writes one more, so of two members who save from the same words the
   * first saves and the rules refuse the second. Absent means 0.
   */
  rev?: number;
  /** The post also went out as texts to the group (set by the texts sender, design exception 73). */
  texted?: true;
  /** A GIF or sticker post: the picture's https address on KLIPY's media host (a post with a GIF needs no text). */
  gif?: string;
  /** The GIF's size in px, so the feed keeps its place before it loads. */
  gifW?: number;
  gifH?: number;
  /**
   * A post's or a poll's own pictures, 1 to 4, in the order picked (design
   * exception 68). Each names its picture under media/{tripId}, which the
   * trip listener never reads, and carries its size, so the Feed keeps its
   * place before the picture loads.
   */
  media?: PictureRef[];
}

/** One picture of a Feed line: its id under media/{tripId}, its size in px, and whether it is a GIF. */
export interface PictureRef {
  id: string;
  w: number;
  h: number;
  gif?: true;
}

/** A picture as stored at media/{tripId}/{mediaId}: who posted it, when, and the picture as a data URL. */
export interface MediaItem {
  by: MemberId;
  at: number;
  /** A JPEG of at most 1280 px on its long side, or a GIF of at most 2.5 MB, as a data URL. */
  data: string;
}

export interface Trip {
  info?: TripInfo;
  crew?: Crew;
  dates?: Dates;
  stay?: Stay;
  parties?: Parties;
  links?: Links;
  places?: Places;
  activity?: Record<string, ActivityEntry>;
  /** Each poll's votes: { entryId: { memberId: option index } }; a vote can change. */
  activityVotes?: Record<string, Record<MemberId, number>>;
  /** Replies under a post or a poll: { entryId: { replyId: reply } }. */
  activityReplies?: Record<string, Record<string, ActivityReply>>;
  /**
   * Emoji on a Feed line: { entryId: { memberId: { key: time added } } }, many per member, as on Discord.
   * The key is features/activity/lib/reactions.ts's. The first version stored { memberId: emoji }; it still reads.
   */
  activityReactions?: Record<string, ActivityReactions>;
}

/** The emoji on one Feed line, per member: { key: time added }, or one emoji string in the first version's shape. */
export type ActivityReactions = Record<MemberId, Record<string, number> | string>;

/** A reply under a feed line: words, or a GIF or sticker from KLIPY (then the words are optional). */
export interface ActivityReply {
  by: MemberId;
  at: number;
  text?: string;
  /** The picture's https address on KLIPY's media host, and its size so the thread keeps its place. */
  gif?: string;
  gifW?: number;
  gifH?: number;
}
