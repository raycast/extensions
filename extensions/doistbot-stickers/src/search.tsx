import { Action, ActionPanel, Clipboard, Grid, Icon, environment, showHUD } from "@raycast/api";
import { showFailureToast, useCachedPromise, useLocalStorage, usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { loadCatalog, offlineStickers, previewFile, pruneCache, stickerFile, type Sticker } from "./catalog";
import { gridColumns, keywords, mostUsed, recordUse, sectionsFor, type Usage } from "./picker";

const layout = { columns: gridColumns, inset: Grid.Inset.Zero };
const pageSize = layout.columns * 6;

const catalogUrl = "https://doistbot-stickers.doist.workers.dev/stickers.json";
const usageKey = `usage:${catalogUrl}`;

function sectionTitle(name: string) {
  return name.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

type TileProps = Omit<Grid.Item.Props, "content"> & { sticker: Sticker };

function StickerTile({ sticker, ...props }: TileProps) {
  // Use a placeholder so one outage doesn't trigger a toast for every visible sticker.
  const { data: preview } = usePromise(
    (item: Sticker) => previewFile(item, environment.supportPath).catch(() => Icon.Image),
    [sticker],
  );
  return <Grid.Item {...props} content={{ value: preview ?? { color: "transparent" }, tooltip: sticker.name }} />;
}

export default function Search() {
  const {
    data: catalog,
    isLoading: loadingCatalog,
    error,
  } = useCachedPromise(loadCatalog, [catalogUrl], {
    failureToastOptions: { title: "Could not load the catalog" },
    onData(stickers) {
      return pruneCache(stickers, environment.supportPath).catch((error) =>
        console.warn("Could not remove outdated stickers", error),
      );
    },
  });
  const { value: usage, setValue: setUsage, isLoading: loadingUsage } = useLocalStorage<Usage>(usageKey, {});
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState(pageSize);

  const offline = Boolean(error);
  const stickers = useMemo(() => {
    if (!catalog) return [];
    const available = offline ? offlineStickers(catalog, environment.supportPath) : catalog;
    return available.map((sticker) => ({ ...sticker, keywords: keywords(sticker) }));
  }, [catalog, offline]);
  const categories = [...new Set(stickers.map((sticker) => sticker.category))].sort();
  const waitingForUsage = loadingUsage && !usage;
  const sections = waitingForUsage ? [] : sectionsFor(stickers, usage ?? {}, query, filter);
  const total = sections.reduce((count, section) => count + section.items.length, 0);
  const loading = loadingCatalog || waitingForUsage;

  async function placeSticker(sticker: Sticker, action: "paste" | "copy") {
    try {
      const file = await stickerFile(sticker, environment.supportPath);
      if (action === "paste") await Clipboard.paste({ file });
      else await Clipboard.copy({ file });
    } catch (error) {
      await showFailureToast(error, {
        title: action === "paste" ? "Could not paste" : "Could not copy",
      });
      return;
    }

    await setUsage(recordUse(usage ?? {}, sticker.id));
    if (action === "copy") await showHUD(`Copied ${sticker.name}`);
  }

  function renderSticker(sticker: Sticker, spaceAfter = false) {
    return (
      <StickerTile
        key={`${sticker.id}:${sticker.copyImage}`}
        id={sticker.id}
        sticker={sticker}
        // Reserve one blank line after a section without adding a selectable grid item.
        title={spaceAfter ? "\u00a0" : undefined}
        actions={
          <ActionPanel title={sticker.name}>
            <Action title="Paste Sticker" icon={Icon.Clipboard} onAction={() => placeSticker(sticker, "paste")} />
            <Action
              title="Copy Sticker"
              icon={Icon.CopyClipboard}
              shortcut={{ modifiers: ["cmd"], key: "c" }}
              onAction={() => placeSticker(sticker, "copy")}
            />
          </ActionPanel>
        }
      />
    );
  }

  // Rank the entire catalog, but fetch previews only as the user scrolls.
  let remaining = limit;
  return (
    <Grid
      {...layout}
      isLoading={loading}
      filtering={false}
      pagination={{ pageSize, hasMore: limit < total, onLoadMore: () => setLimit(limit + pageSize) }}
      onSearchTextChange={(value) => {
        setQuery(value);
        setLimit(pageSize);
      }}
      searchBarPlaceholder="Search by expression, team, name, or category"
      searchBarAccessory={
        <Grid.Dropdown
          tooltip="Filter stickers"
          value={filter}
          onChange={(value) => {
            setFilter(value);
            setLimit(pageSize);
          }}
        >
          <Grid.Dropdown.Item title="All Categories" value="" icon={Icon.AppWindowGrid3x3} />
          <Grid.Dropdown.Item title={mostUsed} value={mostUsed} icon={Icon.Star} />
          {categories.map((name) => (
            <Grid.Dropdown.Item key={name} title={sectionTitle(name)} value={name} />
          ))}
        </Grid.Dropdown>
      }
    >
      {offline && !stickers.length ? (
        <Grid.EmptyView
          icon={Icon.WifiDisabled}
          title="No Stickers Saved Yet"
          description="Connect to the internet and reopen the command to load stickers."
        />
      ) : (
        !loading &&
        !sections.length && (
          <Grid.EmptyView
            icon={Icon.MagnifyingGlass}
            title="No stickers found"
            description={
              filter === mostUsed && !query
                ? "Copy or paste a sticker to see it here."
                : "Try another search or category."
            }
          />
        )
      )}
      {sections.map(({ title, items }, index) => {
        if (remaining <= 0) return null;
        const page = items.slice(0, remaining);
        remaining -= page.length;
        if (title === null) return page.map((sticker) => renderSticker(sticker));
        const lastRow = Math.floor((items.length - 1) / layout.columns) * layout.columns;
        return (
          <Grid.Section key={title} title={sectionTitle(title)} subtitle={String(items.length)} {...layout}>
            {page.map((sticker, i) => renderSticker(sticker, index < sections.length - 1 && i >= lastRow))}
          </Grid.Section>
        );
      })}
    </Grid>
  );
}
