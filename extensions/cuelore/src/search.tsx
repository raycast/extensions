import { Action, ActionPanel, Grid, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { search } from "./api";

/** The library as a grid, searched by meaning and look; the newest saves when empty. */
export default function Command() {
  const [query, setQuery] = useState("");
  const { data = [], isLoading } = usePromise(search, [query], { execute: true });

  return (
    <Grid
      columns={4}
      aspectRatio="4/3"
      fit={Grid.Fit.Fill}
      isLoading={isLoading}
      throttle
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Describe it: calm onboarding, dark finance dashboard…"
    >
      <Grid.EmptyView
        icon={Icon.MagnifyingGlass}
        title={query ? "Nothing matches" : "Your library is empty"}
        description={query ? "Try other words for the look." : "Save a link or an image to start."}
      />
      {data.map((item) => (
        <Grid.Item
          key={item.id}
          content={item.thumb_url ?? Icon.Image}
          title={item.title ?? "Untitled"}
          subtitle={item.category ?? undefined}
          keywords={item.tags}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open in Cuelore" url={item.panel_url} />
              {item.source_url && <Action.OpenInBrowser title="Open Source" url={item.source_url} />}
              {item.image_url && (
                <Action.CopyToClipboard
                  title="Copy Image Link"
                  content={item.image_url}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              )}
              <Action.CopyToClipboard title="Copy Cuelore Link" content={item.panel_url} />
            </ActionPanel>
          }
        />
      ))}
    </Grid>
  );
}
