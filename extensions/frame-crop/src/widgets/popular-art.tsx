import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { createHash } from "crypto";
import { useEffect, useMemo } from "react";
import { setWallpaper } from "../functions/setWallpaper";
import { usePopularArt } from "../functions/usePopularArt";
import { Artwork } from "../types";

const SLIDE_DURATION_MS = 10_000;

// Widgets can't push views, so artwork details open in the Popular Art command.
const openPopularArt = (artwork?: Artwork) =>
  launchCommand({
    name: "get-popular-art",
    type: LaunchType.UserInitiated,
    context: artwork ? { artwork } : undefined,
  });

// Ranks each artwork by a hash of its ID, so the order looks random but stays the same for a given seed.
const shuffle = (artworks: Artwork[], seed: number) =>
  artworks
    .map((artwork) => ({ artwork, rank: createHash("md5").update(`${seed}-${artwork.id}`).digest("hex") }))
    .sort((a, b) => (a.rank < b.rank ? -1 : 1))
    .map(({ artwork }) => artwork);

export default function PopularArtWidget() {
  const { data: popularArt, error, isLoading, revalidate } = usePopularArt();
  // Cached because every widget run starts fresh.
  const [index, setIndex] = useCachedState("popular-art-widget-index", 0);
  const [isPlaying, setIsPlaying] = useCachedState("popular-art-widget-playing", true);
  const [seed, setSeed] = useCachedState("popular-art-widget-seed", 0);

  const data = useMemo(() => shuffle(popularArt, seed), [popularArt, seed]);

  // Pick a seed once and keep it, so the slideshow resumes in the same order.
  useEffect(() => {
    if (!seed) setSeed(Date.now());
  }, [seed]);

  // The list can shrink between runs, so wrap the saved position.
  const artwork = data.length ? data[index % data.length] : undefined;
  const move = (step: number) => setIndex((current) => ((current % data.length) + step + data.length) % data.length);

  // Depends on `index` so that moving manually gives the new artwork its full time.
  useEffect(() => {
    if (!isPlaying || isLoading || data.length < 2) return;
    const timer = setTimeout(() => move(1), SLIDE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [isPlaying, isLoading, data.length, index]);

  return (
    // Widget.Media is the only template that shows a large image. It always draws a play or pause icon, which here
    // reflects the slideshow. Without a duration it has no progress bar.
    <Widget.Media
      isLoading={isLoading}
      media={
        artwork && {
          // Raycast shows `artist` on the line above `title`.
          artist: isPlaying ? "Slideshow playing" : "Slideshow paused",
          title: `${artwork.username} · ${artwork.quality}`,
          artwork: artwork.thumb_url,
          position: 0,
          observedAt: 0,
          isPlaying,
        }
      }
      onTogglePlayback={() => setIsPlaying((current) => !current)}
      actions={
        <ActionPanel>
          {artwork && (
            <>
              <Action title="View Artwork Details" icon={Icon.Eye} onAction={() => openPopularArt(artwork)} />
              <Action
                title="Next Artwork"
                icon={Icon.ArrowRight}
                shortcut={{ modifiers: ["opt"], key: "arrowRight" }}
                onAction={() => move(1)}
              />
              <Action
                title="Previous Artwork"
                icon={Icon.ArrowLeft}
                shortcut={{ modifiers: ["opt"], key: "arrowLeft" }}
                onAction={() => move(-1)}
              />
              <Action
                title="Set Desktop Wallpaper"
                icon={Icon.Monitor}
                onAction={() => setWallpaper({ url: artwork.full_url, id: `${artwork.username}-${artwork.id}` })}
              />
            </>
          )}
          <Action title="Open Popular Art" icon={Icon.AppWindowGrid3x3} onAction={() => openPopularArt()} />
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn't load popular art" : "No artworks yet"}
        subtitle={error ? "Check your connection and reload" : undefined}
      />
    </Widget.Media>
  );
}
