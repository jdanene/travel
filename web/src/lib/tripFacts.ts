import { createContext, useContext } from "react";

/** What the home page knows of the trip that a module's body may need: whether this device is an organizer, and the confirmed dates. */
export interface TripFacts {
  organizer: boolean;
  /** The trip's confirmed dates, "YYYY-MM-DD"; null before the organizer confirms them. */
  dates: { from: string; to: string } | null;
}

const Facts = createContext<TripFacts>({ organizer: false, dates: null });

/** The home page (app/Home.tsx) wraps each module's body in it. */
export const TripFactsProvider = Facts.Provider;

/**
 * The trip facts the home page holds, for a module's body that needs them
 * without its slot handing them down: Stay's lock is an organizer's, and
 * its "No stay yet" rows sit inside the confirmed dates (design exception 65).
 * Outside the home page it reads as no organizer and no dates.
 *
 * Inputs: none.
 * Output: { organizer, dates }.
 * Examples (checked on the emulator at 390 px): the organizer's phone with 15 Feb – 3 Mar confirmed → { organizer: true, dates: { from: "2027-02-15", to: "2027-03-03" } }
 */
export function useTripFacts(): TripFacts {
  return useContext(Facts);
}
