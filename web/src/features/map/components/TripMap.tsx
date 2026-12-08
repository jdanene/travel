import maplibregl, { type GeoJSONSource, type Map as MapLibreMap, type Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Icon } from "../../../components/Icon";
import { Notice } from "../../../components/Notice";
import { WriteNotice } from "../../../components/WriteNotice";
import { PlaceSearch } from "../../../components/PlaceSearch";
import { buzz } from "../../../lib/buzz";
import type { WriteResult } from "../../../lib/db";
import { newPlaceId } from "../../../lib/ids";
import { nearestDestination, searchArea, searchBox, type AreaHit, type PlaceHit } from "../../../lib/placeSearch";
import { usePlaceHits } from "../../../lib/usePlaceHits";
import type { Pin } from "../../../types/pin";
import type { MemberId, PlaceKind } from "../../../types/trip";
import { addPlace, notePlace, removePlace } from "../api/places";
import { BASEMAP_SOURCE, BASEMAP_STYLE, softenBasemap } from "../lib/basemap";
import { groupLabel, groupPins } from "../lib/fan";
import { readWant, type Want } from "../lib/lookFor";
import { AddPlaceForm } from "./AddPlaceForm";
import { PinCard } from "./PinCard";
import "./TripMap.css";

/** How long the map waits for a first tile before it lists the pins instead (case 32); a later tile brings the map back. */
const TILES_WAIT_MS = 8000;

/** The pin icons: the mocks' music and home symbols, and one per kind of friend's place, drawn at one stroke. */
const GLYPH: Record<"venue" | "stay" | PlaceKind, string> = {
  venue: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  stay: '<path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"/>',
  event: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  food: '<path d="M7 3v18M4.5 3v5a2.5 2.5 0 0 0 5 0V3M17.5 21V3c-2.4 1.3-3.5 4-3.5 7.5V13h3.5"/>',
  beach: '<path d="M12 4a8.5 8.5 0 0 1 8.5 8.5h-17A8.5 8.5 0 0 1 12 4zM12 12.5V19a2 2 0 0 0 4 0"/>',
  activity: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  other: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
};
const glyph = (key: keyof typeof GLYPH) => `<svg viewBox="0 0 24 24" aria-hidden="true">${GLYPH[key]}</svg>`;

/** The longest pin label, in characters; a longer name is cut with "…", and the open card shows it whole. */
const LABEL_MAX = 22;

/**
 * A pin's label: the name cut to 22 characters with an ellipsis, so a long
 * name stays inside the map.
 *
 * Inputs: name — the pin's name.
 * Output: the name, or its first 21 characters (trailing space dropped) and "…".
 * Examples (checked on the map):
 *   "Savaya"                                          → "Savaya"
 *   "Little Country Houses – Finley's Fort + hot tub" → "Little Country Houses…"
 */
const pinLabel = (name: string) => (name.length <= LABEL_MAX ? name : `${name.slice(0, LABEL_MAX - 1).trimEnd()}…`);

export interface MapDestination {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

interface TripMapProps {
  tripId: string;
  destinations: MapDestination[];
  pins: Pin[];
  /** This device's member; null before the friend joins, and then there is no "Add to map". */
  memberId: MemberId | null;
  isOrganizer: boolean;
  /** A tap on the open card. */
  onOpen: (pin: Pin) => void;
  /** A pin to open on: the map starts on its destination, centred on it, with its card open. */
  focus?: string;
  /** The trip's event tags ("Big nights"), which the full-screen map filters by; none, no filter row. */
  filters?: Array<{ tag: string; name: string }>;
}

/**
 * The map: the one fancy thing in the app. Every pin of the trip at once
 * (owner, 24 Nov 2026: "If I zoom out on the map to see Thailand, the
 * Philippines and Bali, I expect all the events to show too"), on a calm
 * vector basemap (OpenFreeMap Positron in the app's colours): a white pill
 * pin for each stay, venue and friend's place, and a card for the pin
 * tapped; the open pin fills with the accent. The destination chips and
 * "All" only move the camera: a chip fits its destination's pins, "All"
 * fits every pin; no pin ever hides. Pins whose labels would overlap at the
 * current zoom show as one count pin: "12 in Bali" when it holds a whole
 * destination, else "3 pins". A tap on a count pin zooms in until it
 * splits; pins on one spot list under the map instead. The camera flies,
 * and jumps when the device asks for reduced motion. It draws the pins it
 * is given and knows nothing of stays or shows.
 *
 * Inputs: the trip, the destinations with their centres, the pins, this
 * member and whether it is an organizer, what a tap on the card does, and a
 * pin to start on (the show sheet's "See on the map"). Only the first value
 * of focus counts; the map is mounted afresh each time its module opens.
 * Output: the map. Pins that collide group (case 35). A chip closes the
 * card. A destination with no pins says "No pins yet." Opening a pin in
 * another destination flies there and moves the chip. "Add to map" puts a
 * friend's place on the map: a search for the
 * place by name ("Search for a place"), anywhere in the world, matches
 * near the trip first; a pick drops a crosshair pin there, fills the name
 * and flies to it; "Can't find it? Tap the map instead" leaves tapping, and
 * a tap anywhere on the map moves the pin. The pin drags. The place groups
 * under the trip's nearest destination; when that is another one, the
 * chip moves to it and the camera stays on the new pin. The fields under
 * the map save it; "Cancel" or a chip ends adding. The new pin shows at
 * once, with its card open;
 * with no connection it shows here and reaches the others when the connection
 * is back. When no tile has loaded after 8 seconds, "The map did not load."
 * with "Try again" and a plain list of the pins replace the map; the first
 * tile to arrive, or "Try again", brings the map back. A device that cannot
 * draw the map (no WebGL) gets "This device can't draw the map." and the
 * list for good. The list opens the same cards (case 32).
 *
 * Full screen (owner, 1 Dec 2026: "expand the map and its full screen like
 * google maps", "only things relevant to app"; design exception 58).
 * "Expand", on the map's corner, opens the same map over the whole window;
 * the arrow, Escape or the phone's Back brings the page back as it was. On
 * top: a search for what the trip holds (a club, who is playing, a stay, a
 * friend's place) and, for a member, places anywhere to add; then the
 * destination chips, and a row that keeps only the clubs with an event of
 * one tag ("Big nights"). The open card rises from the foot of the screen
 * (a panel on the left on a desktop). "Add to map" asks for a tap on the
 * map, for a place no search knows. The filter and the search are for full
 * screen only and reset on leaving it.
 *
 * Pins regroup while the camera zooms, and only the pins that split or
 * merge are redrawn ("as smooth as google map ... not clunky at all").
 * Examples (checked at 375 and 1650 px against the live trip):
 *   "Expand" → the map fills the window; the arrow → the page, where it was
 *   full screen, "hugel" → "Hugel · Sat 30 Jan · Savaya"; a tap flies to Savaya and opens its card with its nights
 *   full screen, "Big nights" → only clubs with a Big night; "All" brings every pin back
 *   opens on Bali → "Bali", "Koh Phangan · N pins", …, "All · N pins"; Bali's pins, Savaya among them
 *   "All", or pinch out to Thailand and Bali → one count pin per destination, "N in Bali", "N in Koh Phangan"
 *   a tap on "N in Bali" → the camera fits Bali and the pins split
 *   focus "venue:haad-rin-beach" → Koh Phangan, zoomed on Haad Rin Beach, its card open
 */
/** A map made ahead of time, waiting out of sight; TripMap moves it in when the Map module opens. */
interface Held {
  map: MapLibreMap;
  el: HTMLDivElement;
  /** Whether a first basemap tile has arrived. */
  loaded: boolean;
  /** What the open TripMap does when a basemap tile arrives. */
  onTile?: () => void;
}
let parked: Held | null = null;

/** The out-of-sight box a waiting map sits in, at the size of the Map module on a phone. */
function park(): HTMLDivElement {
  let box = document.getElementById("map-park") as HTMLDivElement | null;
  if (!box) {
    box = document.createElement("div");
    box.id = "map-park";
    box.setAttribute("aria-hidden", "true");
    box.inert = true;
    document.body.append(box);
  }
  return box;
}

/**
 * Makes the map with the app's gestures (owner, 24 Nov 2026: "should be able to zoom in and out on the map with
 * fingers, both on computer and cell"): one-finger drag and two-finger pinch on a phone, trackpad pinch, two-finger
 * scroll and the mouse wheel on a computer, double-click and double-tap zoom, and + / − buttons. No rotation, no tilt.
 * Inputs: the element to draw in and the destination to start on.
 * Output: the map. It throws when the device has no WebGL.
 */
function makeMap(el: HTMLDivElement, centre: { lat: number; lng: number }): MapLibreMap {
  const made = new maplibregl.Map({
    container: el,
    style: BASEMAP_STYLE,
    center: [centre.lng, centre.lat],
    zoom: 10,
    attributionControl: false,
    scrollZoom: true,
    dragPan: true,
    doubleClickZoom: true,
    touchZoomRotate: true,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    renderWorldCopies: false,
  });
  made.touchZoomRotate.disableRotation();
  made.keyboard.disableRotation();
  made.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  made.addControl(new maplibregl.AttributionControl({ compact: false }), "bottom-right");
  made.on("style.load", () => softenBasemap(made));
  return made;
}

/** Marks the held map loaded when its first basemap tile arrives, and tells the open TripMap of each one. */
function watchTiles(held: Held): void {
  held.map.on("data", (event) => {
    if (!(event.dataType === "source" && "sourceId" in event && event.sourceId === BASEMAP_SOURCE && "tile" in event && event.tile)) return;
    held.loaded = true;
    held.onTile?.();
  });
}

/** Asks for the basemap again: its tiles, or the whole style when even that did not arrive. */
function reloadBasemap(map: MapLibreMap): void {
  if (map.getSource(BASEMAP_SOURCE)) map.refreshTiles(BASEMAP_SOURCE);
  else map.setStyle(BASEMAP_STYLE, { diff: false });
}

/**
 * Makes the map ahead of time, out of sight, so the Map module opens at once
 * (owner, 24 Nov 2026: "Don't lazy load the map"). The trip page calls it
 * when the browser is idle after the trip is drawn; the style and the first
 * tiles of the first destination load then. A second call does nothing.
 *
 * Inputs: centre — the first destination.
 * Output: nothing. A device without WebGL keeps nothing; TripMap then shows the list.
 * Examples (checked on the emulator): the trip drawn → a second later the Bali tiles are in; Map opens with them drawn
 */
export function warmMap(centre: { lat: number; lng: number }): void {
  if (parked) return;
  const el = document.createElement("div");
  el.className = "map-fill";
  park().append(el);
  try {
    parked = { map: makeMap(el, centre), el, loaded: false };
  } catch {
    el.remove();
    return;
  }
  watchTiles(parked);
}

/** The chip that fits the camera to every pin of the trip. */
const ALL = "all";

/** The most names a count pin's tooltip lists before "and 7 more". */
const TITLE_NAMES = 5;

/** The bounds around some places, for cameraForBounds. */
const around = (spots: Array<{ lat: number; lng: number }>) =>
  spots.reduce((bounds, spot) => bounds.extend([spot.lng, spot.lat]), new maplibregl.LngLatBounds([spots[0].lng, spots[0].lat], [spots[0].lng, spots[0].lat]));

/** Whether pins sit on one spot (venues at their area's centre, every stay), so no zoom splits them. */
const oneSpot = (spots: Pin[]) => spots.every((spot) => Math.abs(spot.lat - spots[0].lat) < 1e-4 && Math.abs(spot.lng - spots[0].lng) < 1e-4);

/** Whether the device asks for reduced motion. */
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function TripMap({ tripId, destinations, pins: every, memberId, isOrganizer, onOpen, focus, filters = [] }: TripMapProps) {
  const start = useRef(every.find((pin) => pin.id === focus));
  const [full, setFull] = useState(false);
  const [tag, setTag] = useState(ALL);
  const [words, setWords] = useState("");
  // The suggestions under the search show while the friend types, and go once a search runs.
  const [typing, setTyping] = useState(false);
  // An area search (owner, 1 Dec 2026: "has to work like google maps so if i search ribeye things show up"): its places,
  // whether it is running or failed, the place whose card is open, and whether the map moved since.
  const [results, setResults] = useState<{ want: Want; hits: AreaHit[]; wide: boolean } | null>(null);
  const [finding, setFinding] = useState<"idle" | "searching" | "failed">("idle");
  const [hitOn, setHitOn] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  const lastWant = useRef<Want | null>(null);
  const asking = useRef<AbortController | null>(null);
  // What a place added from a search is, for the add form ("Waterfall").
  const [whatFor, setWhatFor] = useState<string | undefined>(undefined);
  const shell = useRef<HTMLDialogElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const hitsId = useId();
  // Full screen may keep only the clubs with an event of one tag; the page's own map holds every pin (exception 24).
  const pins = useMemo(() => (full && tag !== ALL ? every.filter((pin) => pin.events?.some((event) => event.tags.includes(tag))) : every), [every, full, tag]);
  const [view, setView] = useState(start.current?.destination ?? destinations[0]?.id ?? "");
  const [selected, setSelected] = useState<string | null>(start.current?.id ?? null);
  const [group, setGroup] = useState<string[] | null>(null);
  // Why the list stands in for the map: no tile yet ("Try again" brings it back), or no WebGL (for good).
  const [noMap, setNoMap] = useState<"tiles" | "webgl" | null>(null);
  const [mapTries, setMapTries] = useState(0);
  const held = useRef<Held | null>(null);
  const [placing, setPlacing] = useState(false);
  const [spot, setSpot] = useState<{ lat: number; lng: number } | null>(null);
  const [tapping, setTapping] = useState(false);
  const [picked, setPicked] = useState({ name: "", key: 0 });
  const [failure, setFailure] = useState<WriteResult | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  // The pins on the map, by what each stands for, so a redraw changes only those that split or merged.
  const drawn = useRef(new Map<string, Marker>());
  // What a pin's tap does now; a pin outlives the render that made it.
  const acts = useRef({ open: (_pin: Pin) => {}, zoomInto: (_members: Pin[]) => {}, chooseHit: (_id: string) => {} });
  const framed = useRef(false);
  const aim = useRef<Marker | null>(null);
  const row = useRef<HTMLDivElement>(null);

  // Every pin of the trip, in the switch's order of destinations, so a whole destination groups as one.
  const ordered = useMemo(() => {
    const rank = new Map(destinations.map((place, index) => [place.id, index]));
    return [...pins].sort((a, b) => (rank.get(a.destination) ?? destinations.length) - (rank.get(b.destination) ?? destinations.length));
  }, [pins, destinations]);
  const totals = useMemo(() => {
    const counted: Record<string, number> = {};
    for (const pin of pins) counted[pin.destination] = (counted[pin.destination] ?? 0) + 1;
    return counted;
  }, [pins]);
  const count = (id: string) => (id === ALL ? pins.length : (totals[id] ?? 0));
  const chosen = pins.find((pin) => pin.id === selected) ?? null;
  const centre = destinations.find((candidate) => candidate.id === view) ?? destinations[0];

  useEffect(() => {
    if (!box.current || !centre) return;
    // The map made ahead of time (warmMap) is moved in, already drawn; else one is made now.
    let holder = parked;
    parked = null;
    if (!holder) {
      const el = document.createElement("div");
      el.className = "map-fill";
      try {
        holder = { map: makeMap(el, centre), el, loaded: false };
      } catch {
        setNoMap("webgl"); // No WebGL: the list stands in for the map.
        return;
      }
      watchTiles(holder);
    }
    const kept = holder;
    const created = kept.map;
    // The first tile, even a late one, brings the map back.
    kept.onTile = () => setNoMap((now) => (now === "tiles" ? null : now));
    held.current = kept;
    box.current.prepend(kept.el);
    created.resize();
    created.jumpTo({ center: [centre.lng, centre.lat], zoom: 10 });
    // The box changes size with the window and when the module opens; the map follows it. A box hidden behind
    // "The map did not load." keeps the map's last size, so its tiles keep loading and a late one brings it back.
    const watched = box.current;
    const resized = new ResizeObserver(() => watched.clientWidth > 0 && created.resize());
    resized.observe(watched);
    map.current = created;
    return () => {
      kept.onTile = undefined;
      held.current = null;
      resized.disconnect();
      map.current = null;
      framed.current = false;
      for (const marker of drawn.current.values()) marker.remove();
      drawn.current.clear();
      paintResults(created, [], null);
      // Kept for the next opening, out of sight, so the Map opens at once every time.
      park().append(kept.el);
      parked = kept;
    };
    // The map is made once; the chips and the pins move the camera.
  }, []);

  // The wait for a first tile, from the opening and from each "Try again".
  useEffect(() => {
    const kept = held.current;
    if (!kept || kept.loaded) return;
    const timer = setTimeout(() => !kept.loaded && setNoMap("tiles"), TILES_WAIT_MS);
    return () => clearTimeout(timer);
  }, [mapTries]);

  const retryMap = () => {
    if (!map.current) return;
    setNoMap(null);
    setMapTries((n) => n + 1);
    reloadBasemap(map.current);
  };

  /**
   * Fits the camera to a destination's pins, or to every pin for "All"; a
   * destination with no pins shows its centre. Pins outside stay on the map.
   */
  const frame = (target: string, duration: number) => {
    const current = map.current;
    if (!current) return;
    const inside = target === ALL ? pins : pins.filter((pin) => pin.destination === target);
    const spots: Array<{ lat: number; lng: number }> = inside.length ? inside : destinations.filter((place) => target === ALL || place.id === target);
    if (spots.length === 0) return;
    const camera =
      spots.length > 1
        ? current.cameraForBounds(around(spots), { padding: room() ?? (target === ALL ? { top: 48, bottom: 48, left: 88, right: 88 } : 56), maxZoom: 14 })
        : { center: [spots[0].lng, spots[0].lat] as [number, number], zoom: inside.length ? 14 : 10 };
    if (camera) move(current, camera, duration);
  };

  // The first frame, once the pins are in: on the focus pin (the show sheet's "See on the map", a club tapped in Events),
  // else the destination. Zoom 12 shows the pin among its neighbours and the stays (owner, 25 Nov 2026: "so I can see
  // where it is in relation to other places"); the friend zooms in from there.
  useEffect(() => {
    if (!map.current || framed.current || pins.length === 0) return;
    framed.current = true;
    const target = pins.find((pin) => pin.id === focus);
    if (!target) return frame(view, 0);
    setView(target.destination);
    setSelected(target.id);
    move(map.current, { center: [target.lng, target.lat], zoom: 12 }, 0);
  }, [pins.length > 0]);

  /**
   * Draws every pin at the current zoom: a pin alone as itself, colliding pins as one count pin. A pin already on
   * the map stays as it is; only the pins that split, merged or went are added or taken away.
   */
  const draw = useCallback(() => {
    const current = map.current;
    if (!current) return;
    const byId = new Map(ordered.map((pin) => [pin.id, pin]));
    const points = ordered.map((pin) => ({ id: pin.id, destination: pin.destination, ...current.project([pin.lng, pin.lat]) }));
    const kept = new Set<string>();
    for (const found of groupPins(points)) {
      const members = found.ids.map((id) => byId.get(id)!);
      const first = members[0];
      const many = members.length > 1;
      const label = many ? groupLabel(members.map((pin) => pin.destination), totals, destinations) : pinLabel(first.name);
      const key = `${found.ids.join("|")}#${label}`;
      kept.add(key);
      // A count pin sits at the middle of its pins.
      const at = many ? current.unproject([found.x, found.y]) : ([first.lng, first.lat] as [number, number]);
      let marker = drawn.current.get(key);
      if (!marker) {
        const names = members.map((pin) => pin.name);
        const title = names.length > TITLE_NAMES ? `${names.slice(0, TITLE_NAMES).join(", ")} and ${names.length - TITLE_NAMES} more` : names.join(", ");
        const element = pinElement({ glyph: glyph(many ? "other" : first.kind === "place" ? (first.icon ?? "other") : first.kind), label, title, many });
        element.addEventListener("click", (event) => {
          event.stopPropagation();
          if (many) acts.current.zoomInto(members);
          else acts.current.open(first);
        });
        marker = new maplibregl.Marker({ element, anchor: "center" }).setLngLat(at).addTo(current);
        drawn.current.set(key, marker);
      } else if (many) marker.setLngLat(at);
      markOpen(marker.getElement(), found.ids.includes(selected ?? ""));
    }
    for (const [key, marker] of drawn.current) {
      if (kept.has(key)) continue;
      marker.remove();
      drawn.current.delete(key);
    }
  }, [ordered, totals, destinations, selected]);

  useEffect(() => {
    const current = map.current;
    if (!current) return;
    draw();
    // While the camera zooms the pins regroup about ten times a second, so they split under the fingers, not after.
    let last = 0;
    const zooming = () => {
      const now = performance.now();
      if (now - last < 90) return;
      last = now;
      draw();
    };
    current.on("moveend", draw);
    current.on("zoom", zooming);
    return () => {
      current.off("moveend", draw);
      current.off("zoom", zooming);
    };
  }, [draw]);

  /** Goes to full screen or back, as one smooth change where the browser can morph the map. */
  const show = useCallback((next: boolean) => {
    const swap = () => flushSync(() => setFull(next));
    const morph = (document as Document & { startViewTransition?: (change: () => void) => unknown }).startViewTransition;
    if (morph && !still()) morph.call(document, swap);
    else swap();
  }, []);

  const enter = () => {
    buzz();
    // The page keeps the map's room while the map is away, so it does not jump.
    if (slot.current && shell.current) slot.current.style.minHeight = `${shell.current.offsetHeight}px`;
    // The phone's Back leaves full screen.
    window.history.pushState({ ...window.history.state, mapFull: true }, "");
    show(true);
  };
  const leave = () => {
    if (window.history.state?.mapFull) window.history.back();
    else show(false);
  };
  useEffect(() => {
    const back = () => show(false);
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [show]);

  // The same element is the map on the page and the map over the window: a dialog, open in place or open as a modal,
  // so the browser keeps focus inside full screen, Escape leaves it, and nothing on the page can sit above it.
  useLayoutEffect(() => {
    const dialog = shell.current;
    if (!dialog) return;
    if (dialog.open) dialog.close();
    if (full) {
      dialog.showModal();
      // The map itself takes focus, as a sheet with no title row does: a phone draws a ring on whatever button would.
      dialog.focus();
      document.documentElement.style.overflow = "hidden";
    } else {
      dialog.setAttribute("open", "");
      if (slot.current) slot.current.style.minHeight = "";
      setTag(ALL);
      setWords("");
      asking.current?.abort();
      setResults(null);
      setFinding("idle");
      setHitOn(null);
      setMoved(false);
    }
    map.current?.resize();
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [full]);

  // A pin the filter takes away closes its card.
  useEffect(() => {
    if (selected && !pins.some((pin) => pin.id === selected)) setSelected(null);
  }, [pins, selected]);

  // Full screen: a tap on the bare map closes the open card, as on any map.
  useEffect(() => {
    const current = map.current;
    if (!current || !full || placing) return;
    const bare = (event: maplibregl.MapMouseEvent) => {
      // A tap on a search result opens its card; a tap on the bare map closes whatever card is open.
      const hit = current.getLayer(TAP_LAYER) ? current.queryRenderedFeatures(event.point, { layers: [TAP_LAYER] })[0] : undefined;
      const id = hit?.properties?.id;
      if (typeof id === "string") return acts.current.chooseHit(id);
      setSelected(null);
      setGroup(null);
      setHitOn(null);
    };
    current.on("click", bare);
    return () => {
      current.off("click", bare);
    };
  }, [full, placing]);

  // The search's places on the map: a pink dot and the name for each, the open one larger and dark.
  useEffect(() => {
    const current = map.current;
    if (!current) return;
    const paint = () => paintResults(current, results?.hits ?? [], hitOn);
    // A map still fetching its style gets the layers once the style is in; tiles still loading do not hold them back.
    if (styleReady(current)) return paint();
    current.once("style.load", paint);
    return () => {
      current.off("style.load", paint);
    };
  }, [results, hitOn]);

  // A search still running when the map closes is dropped.
  useEffect(() => () => asking.current?.abort(), []);

  // A pointer over a search result shows the hand, as over a pin.
  useEffect(() => {
    const current = map.current;
    if (!current || !results?.hits.length || !window.matchMedia("(hover: hover)").matches) return;
    const over = (event: maplibregl.MapMouseEvent) => {
      if (placing || !current.getLayer(TAP_LAYER)) return;
      current.getCanvas().style.cursor = current.queryRenderedFeatures(event.point, { layers: [TAP_LAYER] }).length ? "pointer" : "";
    };
    current.on("mousemove", over);
    return () => {
      current.off("mousemove", over);
      if (!placing) current.getCanvas().style.cursor = "";
    };
  }, [results, placing]);

  // "Search this area" shows once the friend moves the map after a search, as on any map.
  useEffect(() => {
    const current = map.current;
    if (!current || (!results && finding !== "failed")) return;
    const mark = (event: { originalEvent?: unknown }) => event.originalEvent && setMoved(true);
    current.on("moveend", mark);
    return () => {
      current.off("moveend", mark);
    };
  }, [results, finding]);

  /** Full screen: the room the search and the card take, which a framed view leaves clear. */
  const room = () => {
    if (!full) return null;
    return window.matchMedia("(min-width: 900px)").matches ? { top: 140, bottom: 56, left: 460, right: 88 } : { top: 170, bottom: 72, left: 44, right: 44 };
  };
  /** Full screen: where an opened pin stands, clear of the card: right of the panel on a desktop, above the card on a phone. */
  const aside = (): [number, number] => {
    if (!full) return [0, 0];
    return window.matchMedia("(min-width: 900px)").matches ? [200, 0] : [0, -Math.round(window.innerHeight * 0.14)];
  };

  // On a phone the chips scroll sideways: keep the picked one in sight, as the Events chips do.
  useEffect(() => {
    const picked = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!picked || !row.current) return;
    const box = row.current.getBoundingClientRect();
    const chip = picked.getBoundingClientRect();
    if (chip.left < box.left || chip.right > box.right) row.current.scrollLeft += chip.left - box.left - (box.width - chip.width) / 2;
  }, [view]);

  /** Puts the new place's pin at a spot, anywhere in the world. */
  const placeAt = useCallback(({ lat, lng }: { lat: number; lng: number }) => setSpot({ lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5 }), []);

  // Adding: a tap on the map puts the pin there (the fallback to the search).
  useEffect(() => {
    const current = map.current;
    if (!current || !placing) return;
    const tap = (event: maplibregl.MapMouseEvent) => placeAt(event.lngLat);
    current.on("click", tap);
    current.getCanvas().style.cursor = "crosshair";
    return () => {
      current.off("click", tap);
      aim.current?.remove();
      aim.current = null;
      current.getCanvas().style.cursor = "";
    };
  }, [placing, placeAt]);

  // The new place's pin: a crosshair that drags, wherever the spot is.
  useEffect(() => {
    const current = map.current;
    if (!current || !placing || !spot) return;
    if (!aim.current) {
      const element = document.createElement("div");
      element.className = "mk-aim";
      element.setAttribute("aria-hidden", "true");
      const marker = new maplibregl.Marker({ element, anchor: "center", draggable: true }).setLngLat([spot.lng, spot.lat]).addTo(current);
      marker.on("dragend", () => placeAt(marker.getLngLat()));
      aim.current = marker;
    }
    aim.current.setLngLat([spot.lng, spot.lat]);
  }, [placing, spot, placeAt]);

  const stopPlacing = () => {
    setPlacing(false);
    setSpot(null);
    setTapping(false);
  };

  /** A suggestion picked: the pin drops there, the name fills in, and the map flies to it. */
  const pick = (hit: PlaceHit) => {
    setPicked({ name: hit.name, key: picked.key + 1 });
    placeAt(hit);
    const current = map.current;
    if (current) move(current, { center: [hit.lng, hit.lat], zoom: Math.max(current.getZoom(), 15), offset: aside() }, 900);
  };

  /** Full screen: a place the search found, picked to add: adding starts with the pin already there. */
  const addFound = (hit: PlaceHit) => {
    (document.activeElement as HTMLElement | null)?.blur();
    setSelected(null);
    setGroup(null);
    setFailure(null);
    setWords("");
    setTyping(false);
    setWhatFor(undefined);
    setPlacing(true);
    pick(hit);
  };

  /** "Can't find it? Tap the map instead": the line above the map asks for the tap. */
  const tapInstead = () => {
    setTapping(true);
    box.current?.scrollIntoView({ behavior: still() ? "auto" : "smooth", block: "center" });
  };

  const report = (result: WriteResult) => setFailure(result.ok ? null : result);

  /**
   * Saves the friend's place at the spot and opens its card; the pin shows
   * at once. It groups under the nearest destination; when that is not the
   * one on screen, the switch moves to it without framing it, and the
   * camera goes to the new pin.
   */
  const add = (place: { name: string; kind: PlaceKind; tag?: string; link?: string; description?: string; photo?: string }) => {
    const aim = aside();
    if (!spot || !memberId) return;
    const id = newPlaceId();
    const home = nearestDestination(destinations, spot) ?? view;
    void addPlace(tripId, id, { ...place, destination: home, lat: spot.lat, lng: spot.lng, addedBy: memberId, at: Date.now() }).then(report);
    stopPlacing();
    setGroup(null);
    setHitOn(null);
    setSelected(`place:${id}`);
    if (home !== view) setView(home);
    const current = map.current;
    if (current) move(current, { center: [spot.lng, spot.lat], zoom: Math.max(current.getZoom(), 15), offset: aim }, 900);
  };

  const remove = (pin: Pin) => {
    setSelected(null);
    void removePlace(tripId, pin.id.slice("place:".length)).then(report);
  };
  const removable = (pin: Pin) => pin.kind === "place" && memberId !== null && (pin.addedBy === memberId || isOrganizer);

  /**
   * Opens a pin's card and brings the pin to the middle, close enough that
   * it stands alone; a pin in another destination flies there and moves the switch.
   */
  const open = (pin: Pin) => {
    setGroup(null);
    setHitOn(null);
    setSelected(pin.id);
    const far = pin.destination !== view;
    setView(pin.destination);
    const current = map.current;
    if (current) move(current, { center: [pin.lng, pin.lat], zoom: Math.max(current.getZoom(), 14), offset: aside() }, far ? 1600 : 900);
  };

  /**
   * A tap on a count pin: the camera fits its pins, which splits it; pins on
   * one spot, or too close for any zoom to split, are listed under the map instead.
   */
  const zoomInto = (members: Pin[]) => {
    const current = map.current;
    if (!current) return;
    const camera = oneSpot(members) ? undefined : current.cameraForBounds(around(members), { padding: room() ?? 64, maxZoom: 16 });
    setHitOn(null);
    if (!camera || (camera.zoom ?? 0) - current.getZoom() < 0.5) return setGroup(members.map((pin) => pin.id));
    setGroup(null);
    const home = members[0].destination;
    if (members.every((pin) => pin.destination === home)) setView(home);
    move(current, camera, 900);
  };

  /** A chip: the camera fits that destination, or every pin for "All". No pin hides. */
  const choose = (id: string) => {
    stopPlacing();
    setView(id);
    setSelected(null);
    setGroup(null);
    setHitOn(null);
    if (results || finding === "failed") setMoved(true);
    frame(id, 1600);
  };

  /**
   * Runs an area search where the map is looking: its places replace the
   * last search's, and show as Photon answers, the first within a second,
   * later ones added at the list's foot. A search from the box frames the
   * first places once; "Search this area" leaves the camera where the
   * friend put it. A newer search replaces one still running, which adds
   * nothing more.
   */
  const findHere = async (want: Want, fit: boolean) => {
    const current = map.current;
    if (!current) return;
    asking.current?.abort();
    const stop = new AbortController();
    asking.current = stop;
    lastWant.current = want;
    (document.activeElement as HTMLElement | null)?.blur();
    setTyping(false);
    stopPlacing();
    setSelected(null);
    setGroup(null);
    setHitOn(null);
    setMoved(false);
    setFinding("searching");
    setResults(null);
    const bounds = current.getBounds();
    // The camera frames the first places that come, once; later ones join the map where the friend is looking.
    let fitted = false;
    const show = (hits: AreaHit[], wide: boolean) => {
      setResults({ want, hits, wide });
      if (fitted || hits.length === 0 || !(fit || wide)) return;
      fitted = true;
      const camera = current.cameraForBounds(around(hits), { padding: room() ?? 56, maxZoom: 15 });
      if (camera) move(current, camera, 900);
    };
    try {
      const box = searchBox([bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()]);
      const got = await searchArea(want, box, stop.signal, (hits) => show(hits, false));
      if (stop.signal.aborted) return;
      if (!got) return setFinding("failed");
      show(got.hits, got.wide);
      setFinding("idle");
    } catch {
      // Aborted: a newer search, the search's ×, Escape or leaving full screen replaced it. Anything else failed it.
      if (!stop.signal.aborted) setFinding("failed");
    }
  };
  const submit = () => {
    const want = words.trim().length >= 2 ? readWant(words) : null;
    if (want) void findHere(want, true);
  };
  /** Opens a search result's card and brings it to the middle, clear of the card. */
  const chooseHit = (id: string) => {
    const hit = results?.hits.find((one) => one.id === id);
    const current = map.current;
    if (!hit || !current) return;
    setSelected(null);
    setGroup(null);
    setHitOn(id);
    move(current, { center: [hit.lng, hit.lat], zoom: Math.max(current.getZoom(), 14), offset: aside() }, 900);
  };
  /** "Add to map" on a search result: adding starts with its pin, its name and what it is already there. */
  const addHit = (hit: AreaHit) => {
    const want = results?.want;
    // A search by a place's own name says nothing of what it is; its kind does ("Waterfall").
    setWhatFor(!want || want.byName ? hit.kind : want.label);
    setHitOn(null);
    setFailure(null);
    setPlacing(true);
    pick(hit);
  };
  acts.current = { open, zoomInto, chooseHit };

  // Full screen's search: what the trip holds first (a pin by its name, a club by who plays there).
  const typed = words.trim().toLowerCase();
  const found =
    full && typed.length >= 2
      ? [
          ...every.filter((pin) => pin.name.toLowerCase().includes(typed) || pin.tag?.toLowerCase().includes(typed)).map((pin) => ({ key: pin.id, pin, title: pin.name, line: pin.line })),
          ...every.flatMap((pin) =>
            (pin.events ?? []).filter((event) => event.name.toLowerCase().includes(typed)).map((event) => ({ key: event.id, pin, title: event.name, line: `${event.when} · ${pin.name}` })),
          ),
        ].slice(0, 8)
      : [];
  // Then, for a member, places anywhere, to add.
  const world = usePlaceHits(full && memberId ? words : "", () => near(), destinations);
  const goTo = (pin: Pin) => {
    // The search is done: the phone's keyboard goes, so the card shows.
    (document.activeElement as HTMLElement | null)?.blur();
    setWords("");
    setTyping(false);
    setTag(ALL);
    stopPlacing();
    open(pin);
  };
  const clearSearch = () => {
    asking.current?.abort();
    setResults(null);
    setFinding("idle");
    setHitOn(null);
    setMoved(false);
  };
  // Close: a search result's card goes back to the list; the list closes the search; anything else closes as before.
  const shut = () => {
    if (hitOn) return setHitOn(null);
    if ((results || finding !== "idle") && !placing && !chosen && listed.length === 0) {
      setWords("");
      return clearSearch();
    }
    stopPlacing();
    setSelected(null);
    setGroup(null);
  };
  const listed = group ? ordered.filter((pin) => group.includes(pin.id)) : [];
  const hitShown = results?.hits.find((one) => one.id === hitOn) ?? null;
  // The search's list and its result cards give way to adding, a pin's card and the pins on one spot, and come back after.
  const searchShown = full && !placing && !chosen && listed.length === 0 && (results !== null || finding !== "idle");
  // The tags the trip's places carry, offered when a place is added.
  const placeTags = [...new Set(every.flatMap((pin) => (pin.tag ? [pin.tag] : [])))];
  const inView = count(view);
  const hint = !placing ? null : spot ? "Drag the pin to move it." : tapping ? "Tap the map where it is." : null;
  /** Suggestions lean toward what the map shows, else the destination's centre. */
  const near = () => {
    const view = map.current?.getCenter();
    return view ? { lat: view.lat, lng: view.lng } : { lat: centre?.lat ?? 0, lng: centre?.lng ?? 0 };
  };

  const under = placing || chosen !== null || listed.length > 0 || noMap !== null || inView === 0 || searchShown;
  const startAdding = () => {
    setSelected(null);
    setGroup(null);
    setHitOn(null);
    setWhatFor(undefined);
    setFailure(null);
    setPlacing(true);
    // Full screen has its search on top already, so "Add to map" there asks for the tap.
    if (full) setTapping(true);
  };

  return (
    <div className="map-slot" ref={slot}>
      <dialog
        ref={shell}
        className={`map-shell${full ? " full" : ""}`}
        aria-label="Map"
        tabIndex={-1}
        onCancel={(event) => {
          // Escape: first out of the search, then out of full screen.
          event.preventDefault();
          if (words || results || finding !== "idle") {
            setWords("");
            clearSearch();
          } else leave();
        }}
      >
        <div className="map-head">
          {full && (
            <div className="map-search">
              <button type="button" className="map-back" aria-label="Close full screen" onClick={leave}>
                <Icon name="back" />
              </button>
              <label className="map-find">
                <Icon name="search" size={18} />
                <input
                  type="search"
                  value={words}
                  onChange={(event) => {
                    setWords(event.target.value);
                    setTyping(true);
                    if (!event.target.value) clearSearch();
                  }}
                  onFocus={() => setTyping(true)}
                  onKeyDown={(event) => {
                    // Enter that ends a Thai or Vietnamese keyboard's word is not a search.
                    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                    event.preventDefault();
                    submit();
                  }}
                  placeholder="Search the map"
                  aria-label="Search the map"
                  autoComplete="off"
                  enterKeyHint="search"
                  aria-controls={hitsId}
                  aria-busy={world.state === "searching"}
                />
              </label>
            </div>
          )}
          {full && (
            <div className="map-hits" id={hitsId} aria-live="polite" hidden={!typing || typed.length < 2}>
              <button type="button" className="map-hit-area" onClick={submit}>
                <Icon name="search" size={18} />
                <span>
                  <b>Search “{words.trim()}” here</b>
                  <span>On the map, where you are looking</span>
                </span>
              </button>
              {found.map(({ key, pin, title, line }) => (
                <button key={key} type="button" onClick={() => goTo(pin)}>
                  <b>{title}</b>
                  {line && <span>{line}</span>}
                </button>
              ))}
              {world.hits.length > 0 && (
                <>
                  <h3>Add a place</h3>
                  {world.hits.map((hit) => (
                    <button key={`${hit.name}|${hit.area ?? ""}|${hit.lat}`} type="button" className="map-hit-add" onClick={() => addFound(hit)}>
                      <Icon name="plus" size={18} />
                      <span>
                        <b>{hit.name}</b>
                        {hit.area && <span>{hit.area}</span>}
                      </span>
                    </button>
                  ))}
                  <p className="psearch-credit">Search by Photon · © OpenStreetMap</p>
                </>
              )}
            </div>
          )}
          <div ref={row} className="pills map-pills" role="group" aria-label="Destination">
            {[...destinations, { id: ALL, name: "All" }].map((place) => (
              <button key={place.id} type="button" className="pill" aria-pressed={place.id === view} onClick={() => choose(place.id)}>
                {place.id === view ? place.name : `${place.name} · ${count(place.id)} ${count(place.id) === 1 ? "pin" : "pins"}`}
              </button>
            ))}
          </div>
          {full && moved && !placing && lastWant.current && finding !== "searching" && (
            <button type="button" className="pill map-again" onClick={() => lastWant.current && void findHere(lastWant.current, false)}>
              <Icon name="search" size={16} />
              Search this area
            </button>
          )}
          {full && filters.length > 0 && (
            <div className="pills map-pills" role="group" aria-label="Which events">
              {[{ tag: ALL, name: "Everything" }, ...filters].map((chip) => (
                <button key={chip.tag} type="button" className="pill" aria-pressed={chip.tag === tag} onClick={() => setTag(chip.tag)}>
                  {chip.name}
                </button>
              ))}
            </div>
          )}
        </div>
        {noMap === "tiles" && <Notice onRetry={retryMap}>The map did not load.</Notice>}
        {noMap === "webgl" && <Notice>This device can't draw the map.</Notice>}
        <WriteNotice failure={failure} />
        {placing && !full && <PlaceSearch key={view} near={near} region={destinations} onPick={pick} onTapInstead={tapInstead} />}
        {hint && !full && (
          <p className="map-hint" role="status">
            {hint}
          </p>
        )}
        <div className={`map-box${placing ? " placing" : ""}`} hidden={noMap !== null} role="region" aria-label={view === ALL ? "Map of the trip" : `Map of ${centre?.name ?? ""}`}>
          {/* MapLibre owns this element's classes, so React sets none on it. */}
          <div className="map-gl" ref={box} />
          {!full && (
            <button type="button" className="map-float map-grow" onClick={enter}>
              <Icon name="expand" size={18} />
              Expand
            </button>
          )}
          {full && memberId && !placing && (
            <button type="button" className="map-float map-plus" onClick={startAdding}>
              <Icon name="plus" size={18} />
              Add to map
            </button>
          )}
        </div>
        <div className={`map-under${under ? "" : " empty"}`}>
          {full && under && (
            <button type="button" className="map-shut" aria-label="Close" onClick={shut}>
              <Icon name="close" size={18} />
            </button>
          )}
          {hint && full && (
            <p className="map-hint" role="status">
              {hint}
            </p>
          )}
          {inView === 0 && !placing && <p className="sub" style={{ marginTop: 10 }}>No pins yet.</p>}
          {(noMap !== null || listed.length > 0) && (
            <div className="pin-list">
              {(noMap !== null ? ordered : listed).map((pin) => (
                <button key={pin.id} type="button" aria-pressed={pin.id === selected} onClick={() => open(pin)}>
                  {pin.name}
                </button>
              ))}
            </div>
          )}
          {searchShown && !hitShown && (
            <SearchList
              finding={finding}
              results={results}
              onPick={chooseHit}
              onRetry={() => lastWant.current && void findHere(lastWant.current, true)}
            />
          )}
          {searchShown && hitShown && (
            <article className="pin-card" aria-label={hitShown.name}>
              <span className="h2" style={{ display: "block" }}>
                {hitShown.name}
              </span>
              <span className="sub">{[hitShown.kind, hitShown.area].filter(Boolean).join(" · ")}</span>
              {memberId && (
                <span className="pin-ways">
                  <button type="button" className="pin-go" onClick={() => addHit(hitShown)}>
                    <Icon name="plus" size={16} />
                    Add to map
                  </button>
                </span>
              )}
            </article>
          )}
          {placing && spot && <AddPlaceForm key={picked.key} initialName={picked.name} initialWhat={whatFor} tags={placeTags} onAdd={add} />}
          {chosen && !placing && (
            <PinCard
              pin={chosen}
              onOpen={(pin) => {
                // Events and Stay are on the page, under full screen.
                if (full) leave();
                onOpen(pin);
              }}
              onRemove={removable(chosen) ? () => remove(chosen) : undefined}
              onNote={removable(chosen) ? (note) => void notePlace(tripId, chosen.id.slice("place:".length), note).then(report) : undefined}
            />
          )}
          {memberId && noMap === null && (!full || placing) && (
            <button type="button" className="btn sec map-add" onClick={() => (placing ? stopPlacing() : startAdding())}>
              {!placing && <Icon name="plus" />}
              {placing ? "Cancel" : "Add to map"}
            </button>
          )}
        </div>
      </dialog>
    </div>
  );
}

/**
 * Moves the camera: a smooth flight, or a jump when the device asks for
 * reduced motion or the duration is 0.
 *
 * Inputs: map, the target centre and zoom (and, in full screen, how far from the middle it should stand), and the flight's length in ms.
 * Output: none; the map moves and fires "moveend", which redraws the pins.
 * Examples (checked on screen): Bali → Koh Phangan flies; with reduced motion it jumps.
 */
function move(map: MapLibreMap, camera: maplibregl.CameraOptions & { offset?: [number, number] }, duration: number) {
  if (duration === 0 || still()) map.easeTo({ ...camera, duration: 0 });
  else map.flyTo({ ...camera, duration, essential: false, curve: 1.3 });
}

/**
 * One pin on the map: a white pill with the kind's icon and the name; the
 * open pin fills with the accent; a count pin ("3 pins") shows its icon on
 * the accent. A button, so it takes focus and Enter.
 *
 * Inputs: the icon's SVG, the label, the full name(s) for the tooltip and screen
 * readers, and whether it is a count pin. markOpen() fills the one that holds the open pin.
 * Output: the element MapLibre places; MapLibre owns its transform.
 * Examples (checked at 390 px): Savaya, closed → white pill, green note icon, "Savaya"
 */
function pinElement({ glyph, label, title, many }: { glyph: string; label: string; title: string; many: boolean }) {
  const element = document.createElement("div");
  element.className = "mk-at";
  const button = document.createElement("button");
  button.type = "button";
  button.className = `mk${many ? " many" : ""}`;
  button.title = title;
  button.setAttribute("aria-label", many ? `${label}: ${title}` : title);
  const icon = document.createElement("i");
  icon.innerHTML = glyph;
  const text = document.createElement("span");
  text.textContent = label;
  button.append(icon, text);
  element.append(button);
  return element;
}

/**
 * Fills a pin that holds the open pin, or empties it again.
 * Inputs: the pin's element from pinElement(), and whether it holds the open pin.
 * Output: none.
 * Examples (checked at 390 px): Savaya tapped → its pill fills with the accent; another pin tapped → it is white again
 */
function markOpen(element: HTMLElement, on: boolean) {
  element.classList.toggle("on", on);
  const button = element.firstElementChild;
  button?.classList.toggle("on", on);
  if (on) button?.setAttribute("aria-pressed", "true");
  else button?.removeAttribute("aria-pressed");
}

/**
 * Whether the map's style has arrived, so layers may be added. MapLibre's
 * isStyleLoaded() also waits for every tile, which would hold a search's
 * dots back until the camera's flight to them ends.
 */
const styleReady = (map: MapLibreMap) => Boolean(map.style?._loaded);

/** The search results' layers, bottom to top: a wide clear circle that takes the tap, the dot, the open one, the name. */
const RESULTS = "area-search";
const TAP_LAYER = "area-search-tap";
const RESULT_LAYERS = [TAP_LAYER, "area-search-dot", "area-search-on", "area-search-name"];

/**
 * Draws a search's places on the map in the map's own layers, so they move
 * and zoom with it on the graphics card and names that would overlap are
 * left out until there is room, as on any map: a pink dot with a white
 * ring for each, its name beside it, and the open one larger and dark. The
 * trip's own pins stay above them. No places takes the layers away.
 *
 * Inputs: the map, the places, and the id of the open one, if any.
 * Output: none.
 * Examples (checked at 390 px and 1650 px): "waterfall" over Bali → 40 pink dots with names; one tapped → it turns dark
 */
function paintResults(map: MapLibreMap, hits: AreaHit[], on: string | null) {
  const source = map.getSource(RESULTS) as GeoJSONSource | undefined;
  if (hits.length === 0) {
    for (const layer of [...RESULT_LAYERS].reverse()) if (map.getLayer(layer)) map.removeLayer(layer);
    if (source) map.removeSource(RESULTS);
    return;
  }
  const data: Parameters<GeoJSONSource["setData"]>[0] = {
    type: "FeatureCollection",
    features: hits.map((hit) => ({ type: "Feature", geometry: { type: "Point", coordinates: [hit.lng, hit.lat] }, properties: { id: hit.id, name: hit.name } })),
  };
  if (source) source.setData(data);
  else {
    map.addSource(RESULTS, { type: "geojson", data });
    map.addLayer({ id: TAP_LAYER, type: "circle", source: RESULTS, paint: { "circle-radius": 20, "circle-opacity": 0 } });
    map.addLayer({ id: "area-search-dot", type: "circle", source: RESULTS, paint: { "circle-radius": 7, "circle-color": "#ff3cac", "circle-stroke-color": "#fff", "circle-stroke-width": 2.5 } });
    map.addLayer({ id: "area-search-on", type: "circle", source: RESULTS, filter: ["==", ["get", "id"], ""], paint: { "circle-radius": 11, "circle-color": "#111", "circle-stroke-color": "#fff", "circle-stroke-width": 3 } });
    map.addLayer({
      id: "area-search-name",
      type: "symbol",
      source: RESULTS,
      layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 12.5, "text-anchor": "left", "text-offset": [1, 0], "text-max-width": 11, "text-optional": true },
      paint: { "text-color": "#1c1c1e", "text-halo-color": "#fff", "text-halo-width": 1.6 },
    });
  }
  map.setFilter("area-search-on", ["==", ["get", "id"], on ?? ""]);
}

/**
 * The list under a search: how many it found and where, then one row per
 * place (its name, then what it is and where), each opening its card. Until
 * the first places come: "Searching this area…"; while more may come, the
 * list grows at its foot over a quiet "Searching for more…". With none:
 * what to try. When the search failed: why, and "Try again".
 *
 * Inputs: the search's state, its results, what a row does, what "Try again" does.
 * Output: the list.
 * Examples (checked at 390 px and 1650 px):
 *   "waterfall" over Bali → "40 waterfalls here", "Leke Leke Waterfall / Waterfall · Tabanan", …; one place → "1 place here"
 *   "ribeye" over Bali → at 1.4 s "20 steak places here" and "Searching for more…", then 58, then 60 at 3.8 s, the new rows below (timings checked against Photon)
 *   "ribeye" over Koh Phangan, none → "No steak places in this area. Move the map or zoom out, then tap Search this area."
 */
function SearchList({ finding, results, onPick, onRetry }: { finding: "idle" | "searching" | "failed"; results: { want: Want; hits: AreaHit[]; wide: boolean } | null; onPick: (id: string) => void; onRetry: () => void }) {
  const more = finding === "searching";
  if (more && !results?.hits.length) return <p className="map-found" role="status">Searching this area…</p>;
  if (finding === "failed" || !results) {
    return (
      <div className="map-found" role="alert">
        <p>The search did not answer. Check the connection.</p>
        <button type="button" className="pin-go" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  }
  const { want, hits, wide } = results;
  if (hits.length === 0) return <p className="map-found" role="status">No {want.plural} in this area. Move the map or zoom out, then tap Search this area.</p>;
  return (
    <div className="map-results" aria-busy={more}>
      <p className="map-found" role="status">{wide ? "None in this area. The nearest matches:" : hits.length === 1 ? "1 place here" : `${hits.length} ${want.plural} here`}</p>
      <ul>
        {hits.map((hit) => (
          <li key={hit.id}>
            <button type="button" onClick={() => onPick(hit.id)}>
              <b>{hit.name}</b>
              <span>{[hit.kind, hit.area].filter(Boolean).join(" · ")}</span>
            </button>
          </li>
        ))}
      </ul>
      {more && <p className="map-more">Searching for more…</p>}
    </div>
  );
}
