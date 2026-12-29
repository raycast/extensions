import { Action, ActionPanel, Icon, Image, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";

import { authorizeAndValidate } from "../util/apple-music-auth";
import { Feed, loadWidgetFeed, MusicItem } from "../util/widget-feed";

type Props = { feed: Feed; layout: Widget.List.Props["layout"] };

function ItemActions({ item }: { item: MusicItem }) {
  // Library-only resources may not have a shareable catalog URL.
  const search = encodeURIComponent([item.title, item.subtitle].filter(Boolean).join(" "));
  const target = item.url?.replace(/^https:/, "music:") ?? `music://music.apple.com/search?term=${search}`;
  return (
    <ActionPanel>
      <Action.Open title={item.url ? "Open in Music" : "Search in Music"} icon={Icon.Music} target={target} />
      {item.url && <Action.CopyToClipboard title="Copy Link" content={item.url} />}
    </ActionPanel>
  );
}

export function MusicWidget({ feed, layout }: Props) {
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((value) => value + 1);
  const { data, error, isLoading } = usePromise(
    (source: Feed, revision: number) => loadWidgetFeed(source, revision > 0),
    [feed, revision],
    { onError: () => {} }, // Automatic renders cannot show a toast.
  );
  const signedOut = data === null;
  const title = feed === "mixes" ? "Made for You" : "Recently Played";
  const emptyText = feed === "mixes" ? "No Personal Mixes Yet" : "No Listening History Yet";

  return (
    <Widget.List
      isLoading={isLoading}
      layout={layout}
      actions={
        <ActionPanel>
          {signedOut && (
            <Action
              title="Sign in to Apple Music"
              icon={Icon.Person}
              onAction={async () => {
                await authorizeAndValidate();
                refresh();
              }}
            />
          )}
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={title}
        subtitle={signedOut ? "Sign in to Apple Music" : error ? "Could Not Refresh" : emptyText}
      />
      {data?.map((item) => (
        <Widget.List.Item
          key={item.id}
          id={item.id}
          title={item.title}
          subtitle={item.subtitle}
          icon={item.artwork ? { source: item.artwork, mask: Image.Mask.RoundedRectangle } : Icon.Music}
          actions={<ItemActions item={item} />}
        />
      ))}
    </Widget.List>
  );
}
