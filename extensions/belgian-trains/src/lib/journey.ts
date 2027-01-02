import type { Connection, StopEvent } from "./types";

export function expectedTime(event: { time: number; delay: number }): number {
  return event.time + event.delay;
}

/** Events the traveller actually uses: boarding and alighting of every leg. */
function events(connection: Connection): StopEvent[] {
  return connection.legs.flatMap((leg) => [leg.from, leg.to]);
}

export function canceledAt(connection: Connection): string[] {
  return [
    ...new Set(
      events(connection)
        .filter((e) => e.canceled)
        .map((e) => e.station),
    ),
  ];
}

export function isCanceled(connection: Connection): boolean {
  return events(connection).some((e) => e.canceled);
}

export function hasPlatformChange(connection: Connection): boolean {
  return events(connection).some((e) => e.platformChanged);
}

/** Changes between trains; a walk between two trains counts as one change. */
export function transferCount(connection: Connection): number {
  const trains = connection.legs.filter((leg) => !leg.walking).length;
  return Math.max(0, trains - 1);
}

export function hasWalk(connection: Connection): boolean {
  return connection.legs.some((leg) => leg.walking);
}

/** First connection that is not canceled and has not departed yet. */
export function nextDeparture(connections: Connection[], nowSeconds: number): Connection | undefined {
  return connections
    .filter((c) => !isCanceled(c) && expectedTime(c.departure) >= nowSeconds)
    .sort((a, b) => expectedTime(a.departure) - expectedTime(b.departure))[0];
}
