export type Language = "nl" | "fr" | "en" | "de";

export interface Station {
  id: string;
  name: string;
  standardName: string;
}

export interface StationRef {
  id: string;
  name: string;
}

export interface FavoriteRoute {
  from: StationRef;
  to: StationRef;
}

/** One departure or arrival event. `time` is the SCHEDULED time; the expected time is `time + delay`. */
export interface StopEvent {
  station: string;
  stationId: string;
  time: number;
  delay: number;
  platform: string;
  platformChanged: boolean;
  canceled: boolean;
  walking: boolean;
  vehicle: string;
  direction: string;
}

export interface Leg {
  from: StopEvent;
  to: StopEvent;
  walking: boolean;
}

export interface Transfer {
  station: string;
  /** Seconds between expected arrival and expected departure, as computed by iRail. */
  seconds: number;
}

export interface Connection {
  id: string;
  /** Expected duration in seconds. It already includes delays. */
  duration: number;
  departure: StopEvent;
  arrival: StopEvent;
  legs: Leg[];
  transfers: Transfer[];
  alerts: string[];
}

export interface Departure {
  id: string;
  destination: string;
  time: number;
  delay: number;
  platform: string;
  platformChanged: boolean;
  canceled: boolean;
  left: boolean;
  vehicle: string;
}
