import { SimplifiedJourney, simplifiedJourneys } from "sncf-api-wrapper";
import { FollowedTrain, Journey } from "../types";
import { isNoSolution } from "./errors";
import { FollowedOccurrence, Train, apiDatetime, mergeCancelled, nextOccurrence, occurrenceDeparture } from "./trains";

async function search(
  apiKey: string,
  journey: Journey,
  from: Date,
  count: number,
  freshness: "realtime" | "base_schedule",
): Promise<SimplifiedJourney[]> {
  try {
    return await simplifiedJourneys(apiKey, {
      from: journey.departure.code,
      to: journey.arrival.code,
      datetime: apiDatetime(from),
      datetime_represents: "departure",
      data_freshness: freshness,
      count,
    });
  } catch (e) {
    if (isNoSolution(e)) return [];
    throw e;
  }
}

export async function fetchTrains(apiKey: string, journey: Journey, from: Date, count = 10): Promise<Train[]> {
  const [realtime, base] = await Promise.all([
    search(apiKey, journey, from, count, "realtime"),
    search(apiKey, journey, from, count, "base_schedule"),
  ]);
  return mergeCancelled(realtime, base);
}

export async function fetchNextDeparture(apiKey: string, journey: Journey, now: Date): Promise<Train | undefined> {
  const [next] = await search(apiKey, journey, now, 1, "realtime");
  return next && { journey: next, cancelled: false };
}

export async function fetchFollowedOccurrences(
  apiKey: string,
  followed: FollowedTrain[],
  now: Date,
): Promise<FollowedOccurrence[]> {
  // ponytail: 10 trains reach a train delayed by a few hours on a busy line; a longer delay reads as not running
  const occurrences = await Promise.all(
    followed.map((f) => nextOccurrence(f, now, (at) => fetchTrains(apiKey, f, at, 10))),
  );
  return occurrences.sort((a, b) => occurrenceDeparture(a).getTime() - occurrenceDeparture(b).getTime());
}
