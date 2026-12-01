import type { Trip } from "../../types/trip";

/** The member ids in join order (earliest first, id breaks a tie), so a friend keeps their colour as others join. */
export function joinOrder(trip: Trip): string[] {
  const members = trip.crew?.members ?? {};
  return Object.keys(members).sort(
    (a, b) => members[a].at - members[b].at || a.localeCompare(b),
  );
}
