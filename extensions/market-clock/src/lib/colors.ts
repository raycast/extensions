import { Color } from "@raycast/api";
import { MarketStatus, RegularEvent } from "./schedule";

/** The status as a colored tag: Open, Closed, Holiday, Pre-market, After-hours… */
export function statusTag(status: MarketStatus, openLabel = "Open"): { value: string; color: Color } {
  switch (status.kind) {
    case "regular":
      return { value: openLabel, color: Color.Green };
    case "pre":
      return { value: status.current?.label ?? "Pre-market", color: Color.Yellow };
    case "post":
      return { value: status.current?.label ?? "After-hours", color: Color.Blue };
    case "overnight":
      return { value: "Overnight", color: Color.Purple };
    default:
      if (status.isBreak) return { value: "Lunch break", color: Color.Orange };
      if (status.today.isHoliday) return { value: "Holiday", color: Color.Red };
      return { value: "Closed", color: Color.Red };
  }
}

/** Green while open, purple while waiting for the open. */
export const eventColor = (event: RegularEvent) => (event.kind === "close" ? Color.Green : Color.Purple);
