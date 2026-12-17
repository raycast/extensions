import { Grid, Action, ActionPanel, Icon, LaunchProps, useNavigation } from "@raycast/api";
import { useMemo, useState } from "react";
import saveImage from "./functions/saveImage";
import copyFileToClipboard from "./functions/copyFileToClipboard";
import { setWallpaper } from "./functions/setWallpaper";
import DisplayArtwork from "./display-artwork";
import { ALL_ART, filterArt } from "./functions/filterArt";
import { usePopularArt } from "./functions/usePopularArt";
import { capitalizeFirstChar } from "./functions/utils";
import { Artwork } from "./types";

const PAGE_SIZE = 60;

function GetPopularArt() {
  const { push } = useNavigation();

  const { data, error, isLoading, revalidate } = usePopularArt();
  const [searchText, setSearchText] = useState("");
  const [filter, setFilter] = useState(ALL_ART);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Raycast can only search items that are rendered, so filter here to cover every page.
  const matches = useMemo(() => filterArt(data, searchText, filter), [data, searchText, filter]);
  const sources = useMemo(() => [...new Set(data.map((artwork) => artwork.source))].sort(), [data]);
  const qualities = useMemo(() => [...new Set(data.map((artwork) => artwork.quality))].sort(), [data]);

  return (
    <Grid
      isLoading={isLoading}
      columns={3}
      aspectRatio="16/9"
      fit={Grid.Fit.Fill}
      filtering={false}
      searchBarPlaceholder="Search popular art"
      onSearchTextChange={(text) => {
        setSearchText(text);
        setVisibleCount(PAGE_SIZE);
      }}
      pagination={{
        pageSize: PAGE_SIZE,
        hasMore: visibleCount < matches.length,
        onLoadMore: () => setVisibleCount((count) => count + PAGE_SIZE),
      }}
      searchBarAccessory={
        <Grid.Dropdown
          tooltip="Filter Art"
          onChange={(value) => {
            setFilter(value);
            setVisibleCount(PAGE_SIZE);
          }}
        >
          <Grid.Dropdown.Item title="All Art" value={ALL_ART} />
          <Grid.Dropdown.Section title="Source">
            {sources.map((source) => (
              <Grid.Dropdown.Item key={source} title={capitalizeFirstChar(source)} value={`source:${source}`} />
            ))}
          </Grid.Dropdown.Section>
          <Grid.Dropdown.Section title="Quality">
            {qualities.map((quality) => (
              <Grid.Dropdown.Item key={quality} title={quality} value={`quality:${quality}`} />
            ))}
          </Grid.Dropdown.Section>
        </Grid.Dropdown>
      }
    >
      {matches.length ? (
        matches.slice(0, visibleCount).map((artwork) => (
          <Grid.Item
            key={artwork.id}
            title={artwork.username}
            content={artwork.thumb_url}
            actions={
              <ActionPanel>
                <Action
                  title="View Artwork Details"
                  onAction={() => {
                    push(<DisplayArtwork artwork={artwork} />);
                  }}
                  icon={Icon.Eye}
                />
                <Action
                  title="Set Desktop Wallpaper"
                  onAction={() => {
                    setWallpaper({ url: artwork.full_url, id: `${artwork.username}-${artwork.id}` });
                  }}
                  icon={Icon.Monitor}
                />
                <Action
                  title="Copy to Clipboard"
                  onAction={() => copyFileToClipboard({ url: artwork.full_url, id: artwork.username })}
                  icon={Icon.CopyClipboard}
                />
                <Action
                  title="Download Full"
                  onAction={() => saveImage({ url: artwork.full_url, id: artwork.username, mode: "original" })}
                  icon={Icon.Download}
                />
                <Action
                  title="Download Landscape 4k"
                  onAction={() => saveImage({ url: artwork.full_url, id: artwork.username, mode: "landscape" })}
                  icon={Icon.Download}
                />
                <Action
                  title="Download Portrait 4k"
                  onAction={() => saveImage({ url: artwork.full_url, id: artwork.username, mode: "portrait" })}
                  icon={Icon.Download}
                />
                <Action title="Reload" onAction={() => revalidate()} icon={Icon.ArrowClockwise} />
              </ActionPanel>
            }
          />
        ))
      ) : (
        <Grid.EmptyView
          icon={Icon.XMarkCircle}
          title={data.length ? "No matching art" : error ? "Couldn't load popular art" : "Uh oh!, No artworks yet."}
          description={data.length ? "Try another search or filter" : error?.message}
          actions={
            <ActionPanel>
              <Action title="Reload" onAction={() => revalidate()} icon={Icon.ArrowClockwise} />
            </ActionPanel>
          }
        />
      )}
    </Grid>
  );
}

// The Popular Art widget passes an artwork to open its details directly.
export default function Command({ launchContext }: LaunchProps<{ launchContext?: { artwork?: Artwork } }>) {
  return launchContext?.artwork ? <DisplayArtwork artwork={launchContext.artwork} /> : <GetPopularArt />;
}
