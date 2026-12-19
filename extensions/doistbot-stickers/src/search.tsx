import {
  Action,
  ActionPanel,
  Cache,
  Clipboard,
  Grid,
  Icon,
  Keyboard,
  LocalStorage,
  Toast,
  environment,
  getPreferenceValues,
  showHUD,
  showToast,
} from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import { loadCatalog, offlineStickers, previewFile, stickerFile, type Sticker } from "./catalog";
import { gridColumns, keywords, mostUsed, recordUse, sectionsFor, type Usage } from "./picker";

const layout = { columns: gridColumns, inset: Grid.Inset.Zero };
const pageSize = layout.columns * 6;

const catalogUrl =
  getPreferenceValues<Preferences>().catalogUrl?.trim() || "https://doistbot-stickers.doist.workers.dev/stickers.json";
const cache = new Cache();
const usageKey = `usage:${catalogUrl}`;

function cachedCatalog(): Sticker[] {
  const previous = cache.get(catalogUrl);
  return previous ? JSON.parse(previous) : [];
}

function sectionTitle(name: string) {
  return name.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

type TileProps = Omit<Grid.Item.Props, "content"> & { sticker: Sticker };

function StickerTile({ sticker, ...props }: TileProps) {
  const [preview, setPreview] = useState<string>();
  useEffect(() => {
    let active = true;
    previewFile(sticker, environment.supportPath)
      .catch(() => sticker.copyImage)
      .then((file) => {
        if (active) setPreview(file);
      });
    return () => {
      active = false;
    };
  }, [sticker]);
  return <Grid.Item {...props} content={{ value: preview ?? { color: "transparent" }, tooltip: sticker.name }} />;
}

// Keep the grid items unchanged when keyboard navigation updates the bottom bar.
function StickerGrid({ stickers, ...props }: Grid.Props & { stickers: Sticker[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = stickers.find((sticker) => sticker.id === selectedId);
  return (
    <Grid
      {...props}
      {...layout}
      navigationTitle={selected && `Doistbot Stickers – ${selected.name}`}
      onSelectionChange={setSelectedId}
    />
  );
}

export default function Search() {
  const [catalog, setCatalog] = useState(cachedCatalog);
  const [status, setStatus] = useState<"loading" | "ready" | "offline">("loading");
  const [usage, setUsage] = useState<Usage>();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState(pageSize);

  useEffect(() => {
    let active = true;
    LocalStorage.getItem<string>(usageKey)
      .then((value) => {
        if (active) setUsage(value ? JSON.parse(value) : {});
      })
      .catch(() => {
        if (active) setUsage({});
      });

    loadCatalog(catalogUrl)
      .then((stickers) => {
        if (!active) return;
        setCatalog(stickers);
        setStatus("ready");
        cache.set(catalogUrl, JSON.stringify(stickers));
      })
      .catch((error) => {
        if (!active) return;
        setStatus("offline");
        return showToast({ style: Toast.Style.Failure, title: "Could not load the catalog", message: String(error) });
      });
    return () => {
      active = false;
    };
  }, []);

  const offline = status === "offline";
  const stickers = useMemo(() => {
    const available = offline ? offlineStickers(catalog, environment.supportPath) : catalog;
    return available.map((sticker) => ({ ...sticker, keywords: keywords(sticker) }));
  }, [catalog, offline]);
  const categories = [...new Set(stickers.map((sticker) => sticker.category))].sort();
  const sections = usage ? sectionsFor(stickers, usage, query, filter) : [];
  const total = sections.reduce((count, section) => count + section.items.length, 0);
  const loading = status === "loading" || !usage;

  async function placeSticker(sticker: Sticker, action: "paste" | "copy") {
    try {
      const file = await stickerFile(sticker, environment.supportPath);
      if (action === "paste") await Clipboard.paste({ file });
      else await Clipboard.copy({ file });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: action === "paste" ? "Could not paste" : "Could not copy",
        message: String(error),
      });
      return;
    }

    const next = recordUse(usage ?? {}, sticker.id);
    setUsage(next);
    await LocalStorage.setItem(usageKey, JSON.stringify(next)).catch((error) =>
      console.warn("Could not save sticker usage", error),
    );
    if (action === "copy") await showHUD(`Copied ${sticker.name}`);
  }

  function renderSticker(sticker: Sticker, spaceAfter = false) {
    return (
      <StickerTile
        key={sticker.id}
        id={sticker.id}
        sticker={sticker}
        // Reserve one blank line after a section without adding a selectable grid item.
        title={spaceAfter ? "\u00a0" : undefined}
        actions={
          <ActionPanel>
            <Action title="Paste Sticker" icon={Icon.Clipboard} onAction={() => placeSticker(sticker, "paste")} />
            <Action
              title="Copy Sticker"
              icon={Icon.CopyClipboard}
              shortcut={Keyboard.Shortcut.Common.Copy}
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
    <StickerGrid
      stickers={stickers}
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
    </StickerGrid>
  );
}
