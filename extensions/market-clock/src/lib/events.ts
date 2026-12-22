import { MarketEntry, isOpen } from "./markets";
import { RegularEvent } from "./schedule";
import { formatDuration } from "./time";

/** A market's next regular open or close. */
export interface MarketEvent extends RegularEvent {
  entry: MarketEntry;
}

/** Include both boundaries for rankings, or only the imminent one for one dial per exchange. */
export function upcomingEvents(entries: MarketEntry[], mode: "both" | "nearest" = "both"): MarketEvent[] {
  const events: MarketEvent[] = [];
  for (const entry of entries) {
    const { nextEvent, nextRegularOpen, nextRegularClose } = entry.status;
    if (!nextEvent) continue;
    events.push({ ...nextEvent, entry });
    if (mode === "nearest") continue;
    // The second countdown has no progress span until the first event happens.
    if (nextEvent.kind === "close" && nextRegularOpen) events.push({ kind: "open", at: nextRegularOpen, entry });
    if (nextEvent.kind === "open" && nextRegularClose) events.push({ kind: "close", at: nextRegularClose, entry });
  }
  return events.sort((a, b) => a.at.getTime() - b.at.getTime());
}

export function marketOverview(entries: MarketEntry[]) {
  const events = upcomingEvents(entries);
  return {
    open: entries.filter((e) => isOpen(e.status)),
    nextClose: events.find((e) => e.kind === "close"),
    nextOpen: events.find((e) => e.kind === "open"),
  };
}

/** How far through its current span the event is: session elapsed, or wait elapsed. */
export function eventProgress(event: RegularEvent, now: Date): number | undefined {
  if (!event.since) return undefined;
  const total = event.at.getTime() - event.since.getTime();
  if (total <= 0) return undefined;
  return Math.min(1, Math.max(0, (now.getTime() - event.since.getTime()) / total));
}

export const timeLeft = (event: RegularEvent, now: Date) => formatDuration(event.at.getTime() - now.getTime());

export const eventVerb = (event: RegularEvent) => (event.kind === "close" ? "closes" : "opens");

/** "closes 6h 25m", "opens 9h 25m" */
export const eventPhrase = (event: RegularEvent, now: Date) => `${eventVerb(event)} ${timeLeft(event, now)}`;
