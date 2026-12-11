import { Action, ActionPanel, Icon, LaunchType, Widget, getPreferenceValues, launchCommand } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { getWidgetTrending, TrendingProvider } from "../lib/widgetTrending";
import { save } from "../lib/localGifs";
import { IGif } from "../models/gif";

export default function TrendingGifs() {
  const { provider } = getPreferenceValues<{ provider: TrendingProvider }>();
  const { data, isLoading, error, revalidate } = useCachedPromise(getWidgetTrending, [provider], {
    // Automatic widget runs cannot show feedback UI.
    onError: () => {},
  });

  useEffect(() => {
    const timer = setInterval(() => void revalidate(), 15 * 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);

  async function recordCopy(gif: IGif) {
    try {
      await save(gif, provider, "recent");
    } catch (error) {
      // Copying has already succeeded; recording history must not fail that action.
      console.error("Failed to record GIF usage:", error);
    }
  }

  const [selectedId, setSelectedId] = useState<string>();
  const gifs = data ?? [];
  const index = Math.max(
    0,
    gifs.findIndex((gif) => gif.id === selectedId),
  );
  const gif = gifs[index];
  function move(direction: number) {
    if (gifs.length) setSelectedId(gifs[(index + direction + gifs.length) % gifs.length].id);
  }

  return (
    <Widget.Media
      media={
        gif
          ? {
              title: gif.title || "Untitled GIF",
              artist: `${provider === "klipy" ? "Klipy" : "GIPHY"} · ${index + 1}/${gifs.length}${error ? " · Saved results" : ""}`,
              artwork: gif.large_preview_gif_url || gif.gif_url,
              appIcon: gif.attribution,
              // This is a preview image, with no playback timeline or transport controls.
              position: 0,
              observedAt: 0,
              isPlaying: false,
            }
          : undefined
      }
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {gif && <Action.CopyToClipboard title="Copy GIF Link" content={gif.gif_url} onCopy={() => recordCopy(gif)} />}
          {gifs.length > 1 && (
            <>
              <Action
                title="Next GIF"
                icon={Icon.ArrowRight}
                shortcut={{ modifiers: ["opt"], key: "arrowRight" }}
                onAction={() => move(1)}
              />
              <Action
                title="Previous GIF"
                icon={Icon.ArrowLeft}
                shortcut={{ modifiers: ["opt"], key: "arrowLeft" }}
                onAction={() => move(-1)}
              />
            </>
          )}
          {gif && <Action.OpenInBrowser title="Open GIF in Browser" url={gif.url || gif.gif_url} />}
          <Action
            title="Search for GIFs"
            icon={Icon.MagnifyingGlass}
            onAction={() => launchCommand({ name: "search", type: LaunchType.UserInitiated })}
          />
          <Action title="Refresh Trending GIFs" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn't load trending GIFs" : "No trending GIFs"}
        subtitle={error ? "Check your connection and try refreshing" : "Try refreshing or choose another provider"}
      />
    </Widget.Media>
  );
}
