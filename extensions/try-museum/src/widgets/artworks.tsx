import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { attribution, imageUrl, museumName, type Artwork } from "../lib/artworks";
import { getCatalog } from "../lib/catalog";

const COUNT = 4;

/** The same artworks for everyone's card until the hour turns, spread across the catalog. */
function pick(artworks: Artwork[], hour: number): Artwork[] {
  const count = Math.min(COUNT, artworks.length);
  const start = (hour * 7919) % Math.max(1, artworks.length);
  const step = Math.max(1, Math.floor(artworks.length / COUNT));
  return Array.from({ length: count }, (_, index) => artworks[(start + index * step) % artworks.length]);
}

export default function Artworks() {
  const { data, isLoading, error, revalidate } = useCachedPromise(getCatalog);
  const artworks = pick(data?.artworks ?? [], Math.floor(Date.now() / 3_600_000));

  return (
    <Widget.List
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Find Art by Color"
            icon={Icon.EyeDropper}
            onAction={() => launchCommand({ name: "find-art-by-color", type: LaunchType.UserInitiated })}
          />
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {artworks.map((artwork) => (
        <Widget.List.Item
          key={artwork.id}
          id={artwork.id}
          title={artwork.title}
          subtitle={artwork.artist ?? museumName(artwork)}
          icon={{ value: imageUrl(artwork), tooltip: museumName(artwork) }}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Source Page" url={artwork.sourceUrl} />
              <Action.CopyToClipboard title="Copy Attribution" content={attribution(artwork)} />
              <Action.CopyToClipboard
                title="Copy Palette"
                content={artwork.palette.map((color) => color.hex).join(", ")}
              />
            </ActionPanel>
          }
        />
      ))}
      <Widget.EmptyState
        title={error ? "Could not load artworks" : "No artworks available"}
        subtitle={error ? "Check your connection and reload" : undefined}
      />
    </Widget.List>
  );
}
