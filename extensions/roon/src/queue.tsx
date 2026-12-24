import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useEffect, useState } from "react";
import { NotConnected } from "./components/not-connected";
import { cover } from "./icons";
import { showFailure } from "./run";
import { QUEUE_LIMIT } from "./roon";
import { useRoon } from "./use-roon";
import { formatTime, type QueueItem } from "./view";

export default function Queue() {
  const { roon, zone, isConnected, isLoading, empty } = useRoon();
  const [queue, setQueue] = useState<QueueItem[]>();
  const zoneId = zone?.zone_id;

  useEffect(() => {
    setQueue(undefined);
    if (roon && zoneId) return roon.watchQueue(zoneId, setQueue);
  }, [isConnected, zoneId]);

  const [current, ...next] = (roon && zone && queue) || [];
  const isCut = !!queue && queue.length >= QUEUE_LIMIT;
  const row = (item: QueueItem) => {
    const { line1, line2, line3 } = item.three_line;
    return (
      <List.Item
        key={item.queue_item_id}
        title={line1}
        subtitle={line2}
        // Raycast filters by title only, unless told otherwise.
        keywords={`${line2 ?? ""} ${line3 ?? ""}`.split(/[\s/]+/).filter(Boolean)}
        icon={item.image_key ? cover(roon!.imageUrl(item.image_key)) : Icon.Music}
        accessories={item.length ? [{ text: formatTime(item.length) }] : []}
        actions={
          <ActionPanel>
            <Action
              title="Play from Here"
              icon={Icon.Play}
              onAction={() => roon!.playFromHere(zone!, item).catch(showFailure)}
            />
            <Action.CopyToClipboard
              title="Copy Track Information"
              content={[line1, line2, line3].filter(Boolean).join("\n")}
              shortcut={{ modifiers: ["cmd"], key: "c" }}
            />
          </ActionPanel>
        }
      />
    );
  };

  const isWaiting = isLoading || (!!roon && !!zone && !queue);
  return (
    <List searchBarPlaceholder="Filter by title, artist or album" isLoading={isWaiting}>
      {!roon && !isLoading ? (
        <NotConnected />
      ) : (
        <List.EmptyView icon={Icon.Music} title={isWaiting ? "Loading" : current ? "Nothing Found" : empty.title} />
      )}
      {current ? (
        <List.Section title="Now Playing" subtitle={zone?.display_name}>
          {row(current)}
        </List.Section>
      ) : null}
      {next.length ? (
        <List.Section title="Up Next" subtitle={`${next.length}${isCut ? "+" : ""}`}>
          {next.map(row)}
        </List.Section>
      ) : null}
    </List>
  );
}
