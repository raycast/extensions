import { Action, ActionPanel, Icon, Keyboard, type LaunchProps, List } from "@raycast/api";
import { NotConnected } from "./components/not-connected";
import { cover } from "./icons";
import { open, showFailure } from "./run";
import { readZone } from "./screens";
import { useQueue } from "./use-queue";
import { useRoon } from "./use-roon";
import { formatTime, keywords, QUEUE_LIMIT, type QueueItem, type SavedZone, shortTitle } from "./view";

// Now Playing hands over its zone when it stays with one, which may not be the current one.
type Props = LaunchProps<{ launchContext?: { zone?: SavedZone } }>;

export default function Queue({ launchContext }: Props) {
  const { roon, zone, isConnected, isLoading, empty } = useRoon({ only: readZone(launchContext?.zone) });
  const { queue, isLate, retry } = useQueue({ roon, zone, isConnected });

  const [current, ...next] = (roon && zone && queue) || [];
  const isCut = !!queue && queue.length >= QUEUE_LIMIT;
  const isTimed = !isCut && next.every(({ length }) => length);
  const time = isTimed && formatTime(next.reduce((sum, { length = 0 }) => sum + length, 0));
  const row = (item: QueueItem) => {
    const { line1, line2, line3 } = item.three_line;
    return (
      <List.Item
        key={item.queue_item_id}
        title={shortTitle(line1)}
        subtitle={line2}
        keywords={keywords([line1, line2, line3])}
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
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Music}
          title={isWaiting ? "Loading" : current ? "Nothing Found" : empty.title}
          description={isWaiting || current ? undefined : empty.subtitle}
          actions={
            zone ? undefined : (
              <ActionPanel>
                <Action title="Select Zone" icon={Icon.Speaker} onAction={() => open("select-zone")} />
              </ActionPanel>
            )
          }
        />
      )}
      {current ? (
        <List.Section title="Now Playing" subtitle={zone?.display_name}>
          {row(current)}
        </List.Section>
      ) : null}
      {next.length ? (
        <List.Section
          title="Up Next"
          subtitle={[`${next.length}${isCut ? "+" : ""}`, time].filter(Boolean).join(" · ")}
        >
          {next.map(row)}
        </List.Section>
      ) : null}
    </List>
  );
}
