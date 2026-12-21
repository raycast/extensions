import { Color, Widget } from "@raycast/api";
import { NO_FAVORITES, WidgetActions } from "../components/WidgetActions";
import { useFavoriteEntries } from "../lib/data";
import { eventProgress, timeLeft, marketOverview } from "../lib/events";

/** Three numbers: how many favorites are open, the next close and the next open. */
export default function MarketOverview() {
  const { entries, now, isLoading } = useFavoriteEntries();
  const { open, nextClose, nextOpen } = marketOverview(entries);

  return (
    <Widget.Stats isLoading={isLoading} actions={<WidgetActions />}>
      <Widget.EmptyState {...NO_FAVORITES} />
      {entries.length > 0 && (
        <Widget.Stats.Item
          id="open-now"
          title="Open now"
          value={String(open.length)}
          fraction={open.length / entries.length}
          color={Color.Green}
          tooltip={open.length ? open.map((e) => e.market.shortName).join(" · ") : "No favorite market is open"}
        />
      )}
      {nextClose && (
        <Widget.Stats.Item
          id="next-close"
          title={`${nextClose.entry.market.shortName} closes`}
          value={timeLeft(nextClose, now)}
          fraction={eventProgress(nextClose, now)}
          color={Color.Yellow}
        />
      )}
      {nextOpen && (
        <Widget.Stats.Item
          id="next-open"
          title={`${nextOpen.entry.market.shortName} opens`}
          value={timeLeft(nextOpen, now)}
          fraction={eventProgress(nextOpen, now)}
          color={Color.Purple}
        />
      )}
    </Widget.Stats>
  );
}
