import type { ReactNode } from "react";
import { PhotosProvider } from "../components/Avatars";
import { FlyerTitle } from "../components/FlyerHead";
import { Notice } from "../components/Notice";
import { tripFailureWords } from "../components/noticeWords";
import { PollPage } from "../features/activity/components/PollPage";
import { crewOf } from "../features/crew/api/crew";
import { confirmedDates } from "../features/dates/lib/dates";
import { useEventsFilter, useOpenCities } from "../features/parties/components/EventsFilter";
import { EventPage } from "../features/parties/components/EventPage";
import { PartiesBlock } from "../features/parties/components/PartiesBlock";
import { tagChips, tripTags } from "../features/parties/lib/tags";
import { eventsLink } from "../lib/share";
import { useTrip } from "../lib/useTrip";
import type { Trip } from "../types/trip";
import { JoinNudge } from "./JoinNudge";
import { rememberPoll } from "./lib/afterJoin";
import { joinOrder } from "./lib/joinOrder";
import { nudgeFor } from "./lib/nudge";
import type { SharedRoute } from "./lib/route";
import "./SharedPage.css";

/**
 * The shared pages: every event or one event (owner, 25 Nov 2026: "share
 * the events stand alone", "the same list as the app", "the same styling
 * as the app", "a single event"; layouts A1 and S1), and one poll (owner,
 * 1 Dec 2026: "i want to share the poll stand alone", "any poll"). Each has
 * the trip's title, the one thing, and the join bar at the foot. They open
 * straight from a link, with no splash, for anyone the link reaches, so no
 * friend's face, name, initials or count per event or option shows to a
 * visitor. A visitor's device signs in anonymously only to read the trip;
 * only a member can write, and only a vote or their own poll's words.
 *
 * Inputs: route — which page (lib/route.ts).
 * Output: the page, or one notice when the trip cannot be shown.
 * Examples (checked on the emulator at 390 px and 1650 px):
 *   /trip/<id>/events          → the title, the chips, the list, "You're invited" and "Join the trip"
 *   /trip/<id>/events/<showId> → the title, the event's card and facts, "See all 12 events", the bar
 *   /trip/<id>/polls/<pollId>  → the title, the poll, the bar
 *   /trip/wrong/events         → "This link does not open a trip. Ask the organizer for the link."
 *   emulator down              → "No connection" after 5 seconds in sight
 *   a refused read             → "The trip did not load.", its code, and "Try again"
 */
export function SharedPage({ route }: { route: SharedRoute }) {
  const { tripId } = route;
  const state = useTrip(tripId);

  switch (state.status) {
    case "loading":
      return <div aria-busy="true" />;
    case "offline":
      return <Notice>No connection</Notice>;
    case "notFound":
      return <Notice>This link does not open a trip. Ask the organizer for the link.</Notice>;
    case "failed":
      return (
        <Notice detail={state.reason} onRetry={state.retry}>
          {tripFailureWords(state.reason)}
        </Notice>
      );
    case "ready": {
      const { trip, uid, offline } = state;
      if (route.page === "poll") return <SharedPoll tripId={tripId} pollId={route.pollId} trip={trip} uid={uid} offline={offline} />;
      return (
        <SharedFrame tripId={tripId} trip={trip} uid={uid} offline={offline}>
          {route.page === "events" ? (
            <EveryEvent tripId={tripId} trip={trip} />
          ) : (
            <EventPage trip={trip} showId={route.showId} allHref={eventsLink("", tripId)} />
          )}
        </SharedFrame>
      );
    }
  }
}

interface SharedTrip {
  tripId: string;
  trip: Trip;
  uid: string;
  offline: boolean;
}

/**
 * What every shared page has: the trip's title, its one thing, and the join bar.
 * Inputs: the trip, this device, whether it is offline, what "Join the trip" also does, and the one thing.
 * Output: the page. Examples (checked on the emulator): the three pages above
 */
function SharedFrame({ tripId, trip, uid, offline, onJoin, children }: SharedTrip & { onJoin?: () => void; children: ReactNode }) {
  return (
    <div className="shared">
      {offline && <Notice>No connection</Notice>}
      <header className="shared-head">{trip.info && <FlyerTitle info={trip.info} dates={confirmedDates(trip.dates)} />}</header>
      {children}
      <JoinNudge tripId={tripId} nudge={nudgeFor(trip.crew, uid)} onJoin={onJoin} />
    </div>
  );
}

/**
 * One poll's page. A device that joined the trip votes on it as its member;
 * a visitor reads it, and "Join the trip" brings them back here once they
 * have joined (lib/afterJoin.ts). The trip page draws this too, for that
 * return.
 *
 * Inputs: tripId, pollId, trip, uid, offline.
 * Output: the page.
 * Examples (checked on the emulator at 390 px and 1650 px):
 *   a member  → the poll with its faces and counts; a tap votes; "You're in this trip", "Open the trip"
 *   a visitor → the poll's words; "Join the trip", the splash, "I'm in" and a name → this page, and a tap votes
 */
export function SharedPoll({ tripId, pollId, trip, uid, offline }: SharedTrip & { pollId: string }) {
  const crew = crewOf(trip, uid);
  const viewer =
    crew.memberId && crew.member
      ? {
          memberId: crew.memberId,
          isOrganizer: crew.isOrganizer,
          names: Object.fromEntries(crew.members.map((member) => [member.id, member.name])),
          crewSize: crew.members.length,
          now: Date.now(),
        }
      : null;
  return (
    <PhotosProvider photos={crew.photos} order={joinOrder(trip)}>
      <SharedFrame tripId={tripId} trip={trip} uid={uid} offline={offline} onJoin={viewer ? undefined : () => rememberPoll(tripId, pollId)}>
        <PollPage tripId={tripId} pollId={pollId} entry={trip.activity?.[pollId]} votes={trip.activityVotes?.[pollId]} viewer={viewer} />
      </SharedFrame>
    </PhotosProvider>
  );
}

/**
 * Every event, in the Events module's own card and list, read-only: the
 * list draws with no member, and each row links to its event's page. The
 * filters start at the defaults on every visit (EventsFilter.tsx).
 *
 * Inputs: tripId, trip.
 * Output: the card with the list.
 * Examples (checked on the emulator): "Big nights" picked, Indonesia and its Bali first, closed; tap Bali, then Peggy Gou → /trip/<id>/events/<showId>
 */
function EveryEvent({ tripId, trip }: { tripId: string; trip: Trip }) {
  const [filter, setFilter] = useEventsFilter(tagChips(tripTags(trip)));
  const cities = useOpenCities();
  return (
    <section className="fb shared-list" aria-label="Events">
      <div className="fb-body">
        <PartiesBlock
          tripId={tripId}
          trip={trip}
          memberId={null}
          isOrganizer={false}
          filter={filter}
          onFilter={setFilter}
          cities={cities}
          eventHref={(id) => eventsLink("", tripId, id)}
        />
      </div>
    </section>
  );
}
