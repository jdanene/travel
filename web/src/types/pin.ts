import type { MemberId, PlaceKind } from "./trip";

/**
 * One pin on the map. The app builds pins from the trip (app/lib/pins.ts);
 * the map feature draws them and knows nothing of stays or shows.
 */
/** One event at a venue's pin, as the map's card lists it and its search finds it. */
export interface PinEvent {
  id: string;
  /** "Sat 30 Jan", or "Every Sunday" for a weekly night. */
  when: string;
  /** Who is playing. */
  name: string;
  /** The event's tags ("big"), for the full-screen map's filter. */
  tags: string[];
}

export interface Pin {
  /** Unique across kinds: "venue:savaya", "stay:<stayId>". */
  id: string;
  /** "place": a friend's place from Add to map. */
  kind: "venue" | "stay" | "place";
  destination: string;
  name: string;
  lat: number;
  lng: number;
  /** The second line of the open card: "Club on the cliffs · next show Sat 13 Feb". */
  line: string;
  /** A friend's place only: what it is, for its icon. */
  icon?: PlaceKind;
  /** A friend's place only: its tag, when it has one ("Waterfall"). */
  tag?: string;
  /** A venue only: its events this season, weekly nights first, then by date. */
  events?: PinEvent[];
  /** A stay only: its nights, "Mon 15 – Sun 21 Feb · 6 nights", when the friend gave them. */
  when?: string;
  /** A stay only: its price line, "$2,140 total · $306 a night · $428 each", when the friend typed a price (design exception 62). */
  price?: string;
  /** A stay only: its listing's rating, "★ 4.88 · 26 reviews" or "New", when it has one (design exception 62). */
  rating?: string;
  /** A friend's place: its optional https link. A stay: its listing, when that is an https link. */
  link?: string;
  /** A friend's place only: its optional description and photo. */
  description?: string;
  photo?: string;
  /** A friend's place only: the member who added it, who may remove it. */
  addedBy?: MemberId;
}
