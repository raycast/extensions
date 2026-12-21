import { Widget } from "@raycast/api";
import { NO_FAVORITES, WidgetActions } from "../components/WidgetActions";
import { useFavoriteEntries } from "../lib/data";
import { eventPhrase, marketOverview } from "../lib/events";

/** One line: how many favorites are open and which, or when the next one opens. */
export default function MarketsOpen() {
  const { entries, now, isLoading } = useFavoriteEntries();
  const { open, nextOpen } = marketOverview(entries);

  let { title, subtitle }: { title: string; subtitle?: string } = NO_FAVORITES;
  if (open.length > 0) {
    title = `${open.length} ${open.length === 1 ? "market" : "markets"} open`;
    subtitle = open.map((e) => e.market.shortName).join(" · ");
  } else if (entries.length > 0) {
    title = "All markets closed";
    subtitle = nextOpen ? `${nextOpen.entry.market.shortName} ${eventPhrase(nextOpen, now)}` : undefined;
  }

  return <Widget.Status isLoading={isLoading} title={title} subtitle={subtitle} actions={<WidgetActions />} />;
}
