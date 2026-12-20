import { Widget } from "@raycast/api";

import { CardActions, useWidgetRead } from "../widget-card";
import { libraryStats } from "../widget-data";

/**
 * The photos, videos and screenshots taken this year, and everything in the library. When a read
 * fails after one that worked, the card keeps its figures, marked out of date.
 */
export default function LibraryStats() {
  const { data: items, failure, isLoading } = useWidgetRead(libraryStats, "Couldn't count your library");
  return (
    <Widget.Stats isLoading={isLoading} actions={<CardActions failure={failure} />}>
      <Widget.EmptyState
        title={failure?.title ?? (isLoading ? "Counting your library…" : "Nothing to count yet")}
        subtitle={failure?.message}
      />
      {items?.map((item) => (
        <Widget.Stats.Item
          key={item.id}
          id={item.id}
          title={item.title}
          value={item.value}
          isStale={Boolean(failure)}
          tooltip={failure ? `${failure.title}: showing the last figures read` : item.tooltip}
        />
      ))}
    </Widget.Stats>
  );
}
