import { Action, ActionPanel, Icon } from "@raycast/api";
import { openCommand } from "../lib/commands";

/** Widgets show at most twelve items. */
export const WIDGET_LIMIT = 12;

export const NO_FAVORITES = { title: "No favorite markets", subtitle: "Add favorites in Market Clock" };

const timeline = (
  <Action
    key="timeline"
    title="Open Market Timeline"
    icon={Icon.BarChart}
    onAction={() => openCommand("market-timeline")}
  />
);
const list = (
  <Action key="list" title="Open Market Clock" icon={Icon.List} onAction={() => openCommand("market-clock")} />
);

/** The timeline first for the card; the list first for one market's item. */
export function WidgetActions({ primary = "timeline" }: { primary?: "timeline" | "list" }) {
  return <ActionPanel>{primary === "timeline" ? [timeline, list] : [list, timeline]}</ActionPanel>;
}
