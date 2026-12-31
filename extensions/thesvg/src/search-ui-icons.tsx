import { Action, ActionPanel, Grid, Icon } from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { useState } from "react";
import {
  fetchUiIconImages,
  fetchUiManifest,
  searchUiIcons,
  type UiIconEntry,
} from "./api";
import { inkForTheme, UiIconItem } from "./ui-icon-item";

// A glyph every look draws, used as the preview in the look dropdown.
const SAMPLE_SLUG = "arrow-right";

export default function SearchUiIcons() {
  const [searchText, setSearchText] = useState("");
  const [look, setLook] = useCachedState("ui-look", "outline");
  const ink = inkForTheme();

  const { data: manifest } = useCachedPromise(fetchUiManifest);
  const looks = manifest?.looks ?? ["outline"];
  const total = (manifest?.icons.length ?? 0).toLocaleString("en-US");
  const { data: lookSamples } = useCachedPromise(
    async (names: string[], color: string) => {
      const entries = await Promise.all(
        names.map(
          async (name) =>
            [
              name,
              (await fetchUiIconImages([SAMPLE_SLUG], name, color))[
                SAMPLE_SLUG
              ],
            ] as const,
        ),
      );
      return Object.fromEntries(entries);
    },
    [looks, ink],
  );

  const { data, isLoading, error, revalidate } = useCachedPromise(
    searchUiIcons,
    [searchText || undefined],
    { keepPreviousData: true },
  );
  const icons = data ?? [];
  const slugKey = icons.map((i) => i.slug).join(",");
  const { data: imageSet } = useCachedPromise(
    async (key: string, l: string, color: string) => ({
      look: l,
      map: await fetchUiIconImages(key ? key.split(",") : [], l, color),
    }),
    [slugKey, look, ink],
    { keepPreviousData: true },
  );
  // A kept-over image from the previous look would sit beside the new look's actions.
  const images = imageSet?.look === look ? imageSet.map : undefined;

  const renderItem = (icon: UiIconEntry, showCategory: boolean) => (
    <UiIconItem
      key={icon.slug}
      icon={icon}
      look={look}
      looks={looks}
      image={images?.[icon.slug]}
      showCategory={showCategory}
    />
  );

  return (
    <Grid
      // Eight small cells with inset keep glyphs off the tile edges.
      columns={8}
      inset={Grid.Inset.Large}
      aspectRatio="1"
      fit={Grid.Fit.Contain}
      isLoading={isLoading}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={`Search ${total} UI icons by name, tag or category…`}
      filtering={false}
      searchBarAccessory={
        <Grid.Dropdown tooltip="Icon look" value={look} onChange={setLook}>
          {looks.map((l) => (
            <Grid.Dropdown.Item
              key={l}
              title={l}
              value={l}
              icon={lookSamples?.[l] ?? Icon.Image}
            />
          ))}
        </Grid.Dropdown>
      }
    >
      {searchText ? (
        icons.map((icon) => renderItem(icon, true))
      ) : (
        <Grid.Section
          title="Essentials"
          subtitle={`${icons.length} of ${total} icons. Type to search them all`}
        >
          {icons.map((icon) => renderItem(icon, false))}
        </Grid.Section>
      )}
      {icons.length === 0 && !isLoading && (
        <Grid.EmptyView
          title={error ? "Could not load UI icons" : "No UI icons found"}
          description={error instanceof Error ? error.message : undefined}
          icon={Icon.MagnifyingGlass}
          actions={
            error ? (
              <ActionPanel>
                <Action
                  title="Retry"
                  icon={Icon.ArrowClockwise}
                  onAction={revalidate}
                />
              </ActionPanel>
            ) : undefined
          }
        />
      )}
    </Grid>
  );
}
