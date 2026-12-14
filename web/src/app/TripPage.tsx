import { PhotosProvider } from "../components/Avatars";
import { Notice } from "../components/Notice";
import { tripFailureWords } from "../components/noticeWords";
import {
  crewOf,
  useOrganizerLink,
  type CrewView,
  markMicTipSeen,
  micTipSeen,
} from "../features/crew/api/crew";
import { Invitation } from "../features/crew/components/Invitation";
import { hasJoined } from "../features/crew/lib/crew";
import { Invite } from "../features/crew/components/Invite";
import { OrganizerSignIn } from "../features/crew/components/OrganizerSignIn";
import { PhotoSheet } from "../features/crew/components/PhotoSheet";
import { TextCrew } from "../features/crew/components/TextCrew";
import { YourReply } from "../features/crew/components/YourReply";
import { Activity } from "../features/activity/components/Activity";
import { DatesModule } from "../features/dates/components/DatesModule";
import { Itinerary } from "../features/dates/components/Itinerary";
import { confirmedDates } from "../features/dates/lib/dates";
import { StayModule } from "../features/stay/components/StayModule";
import { LinksModule } from "../features/links/components/LinksModule";
import type { MapDestination } from "../features/map/components/TripMap";
import { useEventsFilter, useOpenCities, type OpenCities } from "../features/parties/components/EventsFilter";
import { EventSheet } from "../features/parties/components/EventSheet";
import { PartiesBlock } from "../features/parties/components/PartiesBlock";
import {
  tagChips,
  tripTags,
  type EventsFilter,
} from "../features/parties/lib/tags";
import type { MapPlace } from "../features/parties/lib/detail";
import { pins } from "./lib/pins";
import { pollLink } from "../lib/share";
import { markDrawn } from "../lib/shown";
import { useTrip } from "../lib/useTrip";
import type { ActivityEntry, Trip } from "../types/trip";
import { lazy, Suspense, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { useEventCheck } from "./CheckEvents";
import { CrewSheet, CrewTitle } from "./CrewBlock";
import { Home } from "./Home";
import { takePoll } from "./lib/afterJoin";
import { crewList } from "./lib/crewList";
import { joinOrder } from "./lib/joinOrder";
import type { ModuleId } from "./lib/modules";
import { SharedPoll } from "./SharedPage";

/**
 * The trip page, kept a thin composition so its layout changes in one
 * place: a failure notice, or the invitation (12/1) before a reply, or the
 * home page (12/2) after it, and at the foot "Organizer sign-in" for a
 * device that is not an organizer, or "Invite" and "Text the crew"
 * for one that is.
 *
 * Inputs: tripId — from the address bar.
 * Output: the page, or one notice when the trip cannot be shown.
 * Once it has drawn anything but the wait, it tells the splash over it
 * (lib/shown.ts, markDrawn), so a tap on "OPEN THE TRIP" no longer waits.
 *
 * Examples (checked on the emulator at 390 px):
 *   a new device    → the invitation
 *   after a reply   → the home page
 *   /trip/wrong     → "This link does not open a trip. Ask the organizer for the link."
 *   emulator down   → "No connection" after 5 seconds in sight
 *   a refused read  → "The trip did not load.", its code, and "Try again"
 */
export function TripPage({ tripId }: { tripId: string }) {
  const state = useTrip(tripId);
  useLayoutEffect(() => {
    if (state.status !== "loading") markDrawn();
  }, [state.status]);

  switch (state.status) {
    case "loading":
      return <div aria-busy="true" />;
    case "offline":
      return <Notice>No connection</Notice>;
    case "notFound":
      return (
        <Notice>
          This link does not open a trip. Ask the organizer for the link.
        </Notice>
      );
    case "failed":
      return (
        <Notice detail={state.reason} onRetry={state.retry}>
          {tripFailureWords(state.reason)}
        </Notice>
      );
    case "ready":
      return (
        <ReadyPage
          tripId={tripId}
          trip={state.trip}
          uid={state.uid}
          offline={state.offline}
        />
      );
  }
}

function ReadyPage({
  tripId,
  trip,
  uid,
  offline,
}: {
  tripId: string;
  trip: Trip;
  uid: string;
  offline: boolean;
}) {
  const crew = crewOf(trip, uid);
  const organizerLink = useOrganizerLink(tripId, uid, crew);
  // The pin the show sheet's "See on the map" asked for. The map reads it once, as it mounts; FocusedMap
  // clears it then, so a later tap on the Map button opens the map as it was.
  const [mapFocus, setMapFocus] = useState<string | null>(null);
  // The stay whose sheet is open (exception 62): a card, a Feed line about a stay, or the map's stay card opens it.
  const [openStay, setOpenStay] = useState<string | null>(null);
  // The event whose sheet a Feed line put up over the Feed, and what went wrong with it (exception 70).
  const [feedShow, setFeedShow] = useState<string | null>(null);
  const [feedProblem, setFeedProblem] = useState<string | null>(null);
  // The events check runs once a friend has joined; a friend who can't make it still sees the list.
  useEventCheck(tripId, trip, crew.member ? crew.memberId : null);
  useWarmMap(trip);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [crewOpen, setCrewOpen] = useState(false);
  const list = crewList(trip);
  // The Events filter; the map does not follow it, it holds every pin (design exception 24).
  const events = useEventsFilter(tagChips(tripTags(trip)));
  const cities = useOpenCities();
  const you =
    crew.memberId && crew.member
      ? { id: crew.memberId, name: crew.member.name }
      : undefined;
  const out = crew.member?.reply === "out";

  // A friend who came from a poll's page goes back to it once they have joined (lib/afterJoin.ts), in place: the
  // listener stays, so the reply still on its way is not cut off. A friend who can't make it stays on the invitation.
  const joined = hasJoined(crew.member);
  const [pollId, setPollId] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (!joined) return;
    const from = takePoll(tripId);
    if (!from) return;
    // In this frame, so the home page never shows first. The splash's own entry in the history keeps its mark.
    window.history.replaceState(window.history.state, "", pollLink("", tripId, from));
    setPollId(from);
  }, [joined, tripId]);
  if (pollId) return <SharedPoll tripId={tripId} pollId={pollId} trip={trip} uid={uid} offline={offline} />;

  return (
    <PhotosProvider photos={crew.photos} order={joinOrder(trip)}>
      {offline && <Notice>No connection</Notice>}
      {organizerLink === "invalid" && (
        <Notice>This organizer link is not valid.</Notice>
      )}
      {/* Before a reply the friend sees the invitation (12/1). A friend who can't make it sees only the
          invitation again, with that reply pressed (owner, 25 Nov 2026: "the bottom part should be removed");
          "I'm in" or "Maybe" brings the trip back. */}
      {!hasJoined(crew.member) && (
        <Invitation tripId={tripId} uid={uid} info={trip.info} dates={confirmedDates(trip.dates)} crew={crew} />
      )}
      {hasJoined(crew.member) && (
        <>
          <Home
            trip={trip}
            memberId={crew.memberId}
            canChangeDates={crew.isOrganizer}
            itinerary={<Itinerary tripId={tripId} itinerary={trip.dates?.itinerary} editor={crew.isOrganizer ? crew.memberId : null} />}
            crew={
              you && (
                <CrewTitle
                  list={list}
                  you={you}
                  onYou={() => setPhotoOpen(true)}
                  onSee={() => setCrewOpen(true)}
                  reply={
                    crew.memberId && (
                      <YourReply
                        tripId={tripId}
                        memberId={crew.memberId}
                        member={crew.member}
                      />
                    )
                  }
                />
              )
            }
            lead={(openModule) =>
              crew.memberId && (
                <>
                  {/* A Feed line about an event puts up its sheet over the Feed; closing it leaves the page as it was. */}
                  {feedProblem && <Notice>{feedProblem}</Notice>}
                  <EventSheet
                    tripId={tripId}
                    trip={trip}
                    memberId={crew.memberId}
                    isOrganizer={crew.isOrganizer}
                    showId={feedShow}
                    onShow={setFeedShow}
                    onSeeMap={(place) => {
                      setMapFocus(`${place.kind}:${place.id}`);
                      openModule("map");
                    }}
                    onProblem={setFeedProblem}
                  />
                  <Activity
                    tripId={tripId}
                    entries={trip.activity}
                    votes={trip.activityVotes}
                    replies={trip.activityReplies}
                    reactions={trip.activityReactions}
                    memberId={crew.memberId}
                    isOrganizer={crew.isOrganizer}
                    names={Object.fromEntries(
                      crew.members.map((member) => [member.id, member.name]),
                    )}
                    crewSize={crew.members.length}
                    thumbOf={(entry) => thumbOf(trip, entry)}
                    texting={crew.member && crew.member.reply !== "out" ? { tripName: trip.info?.name ?? "" } : undefined}
                    micTip={
                      crew.member && !micTipSeen(tripId, crew.memberId, crew.member)
                        ? { onSeen: () => void markMicTipSeen(tripId, crew.memberId!) }
                        : undefined
                    }
                    openerOf={(entry) => {
                      const target = moduleOf(entry);
                      if (target === "crew") return () => setCrewOpen(true);
                      if (!target) return undefined;
                      // A line about a stay that is still listed opens that stay's sheet over Stay.
                      if (target === "stay" && entry.ref && trip.stay?.options?.[entry.ref]) {
                        const stayId = entry.ref;
                        return () => {
                          setOpenStay(stayId);
                          openModule("stay");
                        };
                      }
                      // A line about an event still listed puts up only its sheet, over the Feed: the page does not move
                      // (owner, 13 Dec 2026). A line about an event removed since opens Events, as before.
                      if (target === "parties" && entry.ref && trip.parties?.shows?.[entry.ref]) {
                        const showId = entry.ref;
                        return () => setFeedShow(showId);
                      }
                      return () => openModule(target);
                    }}
                  />
                </>
              )
            }
            content={(openModule) =>
              moduleSlots(
                tripId,
                trip,
                crew,
                openModule,
                events,
                cities,
                { pin: mapFocus, clear: () => setMapFocus(null) },
                (place) => {
                  setMapFocus(place ? `${place.kind}:${place.id}` : null);
                  openModule("map");
                },
                { open: openStay, set: setOpenStay },
              )
            }
          />
        </>
      )}
      {/* The organizer signs in with Google from any phone (D15); an organizer no longer needs it,
          and finds "Invite" and "Text the crew" in its place. */}
      {crew.isOrganizer ? (
        !out && (
          <div className="organizer-foot">
            <Invite tripId={tripId} info={trip.info} />
            <TextCrew
              tripId={tripId}
              tripName={trip.info?.name ?? ""}
              from={crew.member?.name}
              members={crew.byId}
            />
          </div>
        )
      ) : (
        <OrganizerSignIn tripId={tripId} />
      )}
      {crew.memberId && (
        <CrewSheet
          open={crewOpen}
          list={list}
          youId={crew.memberId}
          onClose={() => setCrewOpen(false)}
          renames={crew.isOrganizer ? { tripId, crew } : undefined}
        />
      )}
      {crew.memberId && crew.member && (
        <PhotoSheet
          open={photoOpen}
          tripId={tripId}
          memberId={crew.memberId}
          member={crew.member}
          crew={crew}
          onClose={() => setPhotoOpen(false)}
        />
      )}
    </PhotosProvider>
  );
}

/**
 * What each module shows when open: one slot per module, so each module's
 * ticket plugs in here without touching the home page's layout.
 *
 * Inputs: the trip id, the trip, the crew view of this device, the events
 * check (its line sits at the foot of Events for the organizer), a way to
 * open another module, the Events filter and its open cities, the pin the map should open on, and a way to open
 * the map (on one place, or as it was).
 * Output: the content for each module; null until its ticket fills it.
 * Examples (checked on screen): the Dates slot holds the Dates module.
 */
/** The map's code is its own file, so MapLibre is not run before the first paint. useWarmMap fetches and runs it right
 * after, under the splash (exception 64). */
const loadMap = () => import("../features/map/components/TripMap");
const TripMap = lazy(() =>
  loadMap().then((module) => ({ default: module.TripMap })),
);

/**
 * Readies the Map module once the trip is drawn (owner, 24 Nov 2026: "Don't lazy load the map, load it immediately
 * so there isn't a delay"): when the browser is next idle, it loads the map's code and makes the map out of sight on
 * the first destination, so its style and first tiles are in before the friend opens Map. It starts under the splash,
 * so the map is ready at the tap (exception 64). On Save-Data the map still waits for its first opening.
 * Inputs: the trip. Output: nothing.
 * Examples (checked on the emulator): the trip drawn under the splash → about a second later the Bali map is made; Map opens drawn
 */
function useWarmMap(trip: Trip): void {
  const first = mapDestinations(trip)[0];
  useEffect(() => {
    const saveData =
      (navigator as Navigator & { connection?: { saveData?: boolean } })
        .connection?.saveData === true;
    if (!first || saveData) return;
    const go = () =>
      void loadMap()
        .then((module) => module.warmMap(first))
        .catch(() => {});
    const idle = window.requestIdleCallback
      ? window.requestIdleCallback(go, { timeout: 1500 })
      : window.setTimeout(go, 300);
    return () => {
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
    // Once, for the first destination the trip had when it was drawn.
  }, [first?.id]);
}

function moduleSlots(
  tripId: string,
  trip: Trip,
  crew: CrewView,
  openModule: (id: ModuleId | null) => void,
  [filter, setFilter]: [EventsFilter, (next: EventsFilter) => void],
  cities: OpenCities,
  mapFocus: { pin: string | null; clear: () => void },
  seeMap: (place?: MapPlace) => void,
  stays: { open: string | null; set: (id: string | null) => void },
): Record<ModuleId, ReactNode> {
  return {
    dates: crew.memberId && (
      <DatesModule
        tripId={tripId}
        info={trip.info}
        dates={trip.dates}
        expected={crew.expected}
        members={crew.byId}
        memberId={crew.memberId}
        isOrganizer={crew.isOrganizer}
        onClose={() => openModule(null)}
      />
    ), // Trip 7: the Dates module.
    stay: crew.memberId && (
      <StayModule
        tripId={tripId}
        stay={trip.stay}
        destinations={destinationList(trip)}
        areas={Object.values(trip.places?.areas ?? {})}
        names={Object.fromEntries(
          crew.members.map((member) => [member.id, member.name]),
        )}
        memberId={crew.memberId}
        openStay={stays.open}
        onOpenStay={stays.set}
      />
    ), // Trip 9: the Stay module; a stay's sheet opens over it (exception 62).
    parties: (
      <>
        <PartiesBlock
          tripId={tripId}
          trip={trip}
          memberId={crew.memberId}
          isOrganizer={crew.isOrganizer}
          onSeeMap={seeMap}
          filter={filter}
          onFilter={setFilter}
          cities={cities}
        />
        {/* The daily events check runs on its own; the owner asked for no button (24 Nov 2026). */}
      </>
    ), // Trip 11: the Events module (code: parties). A show's sheet opens the map on its venue; the organizer's events check sits at its foot.
    links: crew.memberId && (
      <LinksModule
        tripId={tripId}
        links={trip.links}
        destinations={destinationList(trip)}
        names={Object.fromEntries(
          crew.members.map((member) => [member.id, member.name]),
        )}
        memberId={crew.memberId}
        isOrganizer={crew.isOrganizer}
      />
    ), // Trip 16: the Links module.
    map: (
      <Suspense fallback={<div className="map-wait" aria-busy="true" />}>
        <FocusedMap focus={mapFocus}>
          <TripMap
            tripId={tripId}
            destinations={mapDestinations(trip)}
            pins={pins(trip)}
            memberId={crew.memberId}
            isOrganizer={crew.isOrganizer}
            focus={mapFocus.pin ?? undefined}
            filters={tagChips(tripTags(trip))}
            onOpen={(pin) => {
              // A stay's card opens Stay with that stay's sheet (exception 62).
              if (pin.kind === "stay") stays.set(pin.id.replace(/^stay:/, ""));
              openModule(pin.kind === "stay" ? "stay" : "parties");
            }}
          />
        </FocusedMap>
      </Suspense>
    ), // Trip 12: the Map module. A stay card opens Stay with its sheet; a venue card opens Parties.
  };
}

/**
 * Hands the map its focus pin once. It sits inside the map's Suspense, so
 * its effect runs only after the lazy map has loaded and read the pin; then
 * it clears the pin, and a later tap on the Map button opens the map as it was.
 *
 * Inputs: focus — the pin and how to clear it; children — the map.
 * Output: the map.
 * Examples (checked on the emulator): "See on the map" on Peggy Gou → Savaya's card open; Map button later → all Bali pins
 */
function FocusedMap({
  focus,
  children,
}: {
  focus: { pin: string | null; clear: () => void };
  children: ReactNode;
}) {
  useEffect(() => {
    if (focus.pin) focus.clear();
    // Once per mount: the map reads its focus only as it mounts.
  }, []);
  return <>{children}</>;
}

/**
 * The destinations the map switches between, with their centres, in the
 * trip file's order. A destination with no centre is left out.
 *
 * Inputs: the trip.
 * Output: { id, name, lat, lng } for each destination.
 * Examples (checked on screen): the example trip → Bali, then Koh Phangan
 */
function mapDestinations(trip: Trip): MapDestination[] {
  return Object.entries(trip.info?.destinations ?? {})
    .filter(([, place]) => place.lat !== undefined && place.lng !== undefined)
    .map(([id, place]) => ({
      id,
      name: place.name,
      lat: place.lat!,
      lng: place.lng!,
    }));
}

/** The trip's destinations as { id, name }, in the trip file's order. */
function destinationList(trip: Trip): Array<{ id: string; name: string }> {
  return Object.entries(trip.info?.destinations ?? {}).map(([id, place]) => ({
    id,
    name: place.name,
  }));
}

/**
 * Where a tap on an automatic Activity line goes: the module its thing
 * lives in, or the crew sheet for a join or a reply. Posts and polls open
 * nothing; they act in place. A line about a stay still listed also opens
 * that stay's sheet (the Feed's opener, exception 62); a line about an
 * event still listed puts up that event's sheet over the Feed instead of
 * opening Events (exception 70).
 * Inputs: the line. Output: a module id, "crew", or null.
 * Examples (checked on the emulator): "KA added a place: Cliffside villa" → "stay"; "RJ joined" → "crew";
 *   "DO added a stay in Kuta: …" → "stay", and the page opens the Kuta stay's sheet (1 Dec 2026)
 */
function moduleOf(entry: ActivityEntry): ModuleId | "crew" | null {
  switch (entry.kind) {
    case "joined":
    case "reply-changed":
      return "crew";
    case "dates-added":
    case "dates-confirmed":
    case "dates-changed":
      return "dates";
    case "stay-added":
    case "stay-confirmed":
      return "stay";
    case "event-added":
    case "event-in":
    case "event-found":
      return "parties";
    case "link-added":
      return "links";
    case "place-added":
      return "map";
    default:
      return null;
  }
}

/**
 * The small picture beside an Activity line, where its thing has one: a
 * stay's photo, a link's thumbnail, a friend's place's photo. A thing
 * removed since has none.
 * Inputs: the trip and the line. Output: an image address, or undefined.
 * Examples (checked on screen): "KA added a place: Cliffside villa" → the villa's listing photo
 */
function thumbOf(trip: Trip, entry: ActivityEntry): string | undefined {
  if (!entry.ref) return undefined;
  if (entry.kind === "stay-added" || entry.kind === "stay-confirmed")
    return trip.stay?.options?.[entry.ref]?.photoUrl;
  if (entry.kind === "link-added")
    return trip.links?.items?.[entry.ref]?.thumbUrl;
  if (entry.kind === "place-added")
    return trip.places?.custom?.[entry.ref]?.photo;
  return undefined;
}
