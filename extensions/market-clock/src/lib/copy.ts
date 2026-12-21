import { MarketStatus, StatusKind } from "./schedule";
import { formatDuration, humanDuration, zonedParts } from "./time";

function partOfDay(hour: number): string {
  if (hour < 5) return "Late night";
  if (hour < 12) return "Morning";
  if (hour < 17) return "Afternoon";
  if (hour < 21) return "Evening";
  return "Night";
}

function whatHappensNext(kind: StatusKind | undefined, from: StatusKind): string {
  switch (kind) {
    case "regular":
      return from === "closed" ? "open for regular trading" : "open fully";
    case "pre":
      return "open for pre-market trading";
    case "post":
      return "move to after-hours trading";
    case "overnight":
      return "move to overnight trading";
    case "closed":
    default:
      return from === "regular" ? "close" : "close fully";
  }
}

/** A friendly two-part sentence: the situation, then the next change in bold markdown. */
export function statusSentence(status: MarketStatus, now: Date, timeZone: string): string {
  const greeting = partOfDay(zonedParts(now, timeZone).hour);
  let lead: string;
  switch (status.kind) {
    case "pre":
      lead = `${greeting}. Market is open for pre-market trading.`;
      break;
    case "regular":
      lead = status.today.earlyClose
        ? `Market is open, closing early today for ${status.today.earlyClose.name}.`
        : "Market is open for regular trading.";
      break;
    case "post":
      lead = `${greeting}. Regular trading is over; after-hours is live.`;
      break;
    case "overnight":
      lead = "Night owls only — overnight trading is live.";
      break;
    default:
      if (status.isBreak) lead = "Lunch break — trading pauses midday.";
      else if (status.today.isHoliday) lead = `Market closed today for ${status.today.closedReason}.`;
      else if (status.today.closedReason === "Weekend") lead = "Enjoy the weekend — this market is closed.";
      else lead = "Time for a walk — this market is closed.";
  }

  if (!status.nextChange) return lead;
  const wait = humanDuration(status.nextChange.getTime() - now.getTime());
  let next = `It'll ${whatHappensNext(status.nextKind, status.kind)} in ${wait}.`;
  if (status.isBreak) next = `Trading resumes in ${wait}.`;
  else if (status.kind === "regular" && status.nextKind !== "closed" && status.nextKind !== "regular") {
    next = `Regular trading closes in ${wait}, followed by ${status.nextLabel?.toLowerCase() ?? "extended session"}.`;
  } else if (status.kind === "regular" && status.nextKind === "regular") {
    next = `It'll close in ${wait}.`;
  }
  return `${lead} **${next}**`;
}

/** Short countdown for list accessories and the menu bar, e.g. "closes in 2h 5m". */
export function shortCountdown(status: MarketStatus, now: Date): string | undefined {
  if (!status.nextChange) return undefined;
  const left = formatDuration(status.nextChange.getTime() - now.getTime());
  if (status.isBreak) return `resumes in ${left}`;
  if (status.kind === "regular") return `closes in ${left}`;
  if (status.kind === "closed") {
    return status.nextKind === "regular" ? `opens in ${left}` : `${labelFor(status.nextKind)} in ${left}`;
  }
  if (status.nextKind === "closed") return `closes in ${left}`;
  if (status.nextKind === "regular") return `opens in ${left}`;
  return `${labelFor(status.nextKind)} in ${left}`;
}

function labelFor(kind: StatusKind | undefined): string {
  switch (kind) {
    case "pre":
      return "pre-market";
    case "post":
      return "after-hours";
    case "overnight":
      return "overnight";
    case "regular":
      return "open";
    default:
      return "closed";
  }
}

/** "NYSE: Open (closes in 2h 5m)", for the clipboard. */
export function copyStatus(shortName: string, status: MarketStatus, now: Date): string {
  const countdown = shortCountdown(status, now);
  return `${shortName}: ${status.label}${countdown ? ` (${countdown})` : ""}`;
}
