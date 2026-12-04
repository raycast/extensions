export interface Preferences {
  sncfApiKey: string;
}

export const STORAGE_JOURNEYS_KEY = "journeys";

export type Journey = {
  departure: StopPoint;
  arrival: StopPoint;
};

export type StopPoint = {
  name: string;
  code: string;
};

export type DefaultSNCFApiResponse = {
  regions?: unknown[];
  context?: unknown;
  links?: unknown[];
  message?: string;
};

export const STORAGE_FOLLOWED_KEY = "followedTrains";

// A followed train is a journey plus its scheduled departure time ("HH:mm")
export type FollowedTrain = Journey & { departureTime: string };
