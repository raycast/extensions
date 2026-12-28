import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useEffect, useState } from "react";
import { NotConnected } from "./components/not-connected";
import { cover } from "./icons";
import { showFailure } from "./run";
import { QUEUE_LIMIT } from "./roon";
import { useRoon } from "./use-roon";
import { formatTime, type QueueItem } from "./view";

// How long Roon may take to send the queue before the list says that it did not.
const QUEUE_WAIT = 8000;

export default function Queue() {
  const { roon, zone, isConnected, isLoading, empty } = useRoon();
  const [queue, setQueue] = useState<QueueItem[]>();
  const [isLate, setIsLate] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const zoneId = zone?.zone_id;

  useEffect(() => {
    setQueue(undefined);
    setIsLate(false);
    if (!roon || !zoneId) return;
    const timer = setTimeout(() => setIsLate(true), QUEUE_WAIT);
    const stop = roon.watchQueue(zoneId, (items) => {
      clearTimeout(timer);
      setIsLate(false);
      setQueue(items);
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [isConnected, zoneId, attempt]);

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
              icon={Icon.CopyClipboard}
              content={[line1, line2, line3].filter(Boolean).join("\n")}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          </ActionPanel>
        }
      />
    );
  };

  const isWaiting = isLoading || (!!roon && !!zone && !queue && !isLate);
  return (
    <List searchBarPlaceholder="Filter by title, artist or album" isLoading={isWaiting}>
      {!roon && !isLoading ? (
        <NotConnected />
      ) : roon && isLate ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Load"
          description="Roon did not answer. Check Roon, then try again."
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={() => setAttempt((count) => count + 1)} />
            </ActionPanel>
          }
        />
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
