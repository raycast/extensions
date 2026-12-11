import { Action, ActionPanel, Color, Grid, Icon, Image, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ReactNode, useMemo, useState } from "react";
import { addPathsToDroppy, selectedFinderPaths, showNoSelectionToast } from "./add-to-shelf";
import { DroppyGate } from "./components/DroppyGate";
import { failedWithoutData, LoadFailure } from "./components/LoadFailure";
import { openDroppy, readJSONResource, tool } from "./lib/droppy";
import { showDroppyFailure, withToast } from "./lib/feedback";
import { formatBytes, formatFullDate, parseDate, plural } from "./lib/format";
import { useLiveRefresh } from "./lib/hooks";
import { useThumbnails } from "./lib/thumbnails";
import { DroppyIcon, Glyph, Muted, tinted } from "./lib/theme";
import { shareWithDroppyCloud } from "./share-with-droppy-cloud";
import { TransformFiles } from "./transform-files";

/**
 * One item of `droppy://shelf` or `droppy://basket` (FilesMCPCapability.swift,
 * the files_search shape). `path` is there only while the file exists; a web
 * link (a .webloc) also has `url`. "basket" is Droppy's API name for the File Tray.
 */
export type ShelfEntry = {
  source: "shelf" | "basket";
  id: string;
  name: string;
  path?: string;
  url?: string;
  kind: "image" | "video" | "audio" | "pdf" | "document" | "folder" | string;
  date?: string | null;
  size_bytes?: number;
  pinned?: boolean;
  exists?: boolean;
};

type ShelfData = { shelf: ShelfEntry[]; tray: ShelfEntry[] };
type Filter = "all" | "shelf" | "tray";

const KIND_LABELS: Record<string, string> = {
  image: "Image",
  video: "Video",
  audio: "Audio",
  pdf: "PDF",
  document: "Document",
  folder: "Folder",
};

export async function loadShelf(): Promise<ShelfData> {
  const [shelf, tray] = await Promise.all([
    readJSONResource<{ items?: ShelfEntry[] }>("droppy://shelf"),
    readJSONResource<{ items?: ShelfEntry[] }>("droppy://basket"),
  ]);
  return { shelf: shelf.items ?? [], tray: tray.items ?? [] };
}

/** "1.2 MB", a link's host, or the kind: the one line under a tile. */
export function entrySubtitle(entry: ShelfEntry): string {
  if (entry.url) {
    try {
      return new URL(entry.url).host.replace(/^www\./, "");
    } catch {
      return "Link";
    }
  }
  if (!entry.path) return "Missing";
  if (entry.size_bytes !== undefined) return formatBytes(entry.size_bytes);
  return KIND_LABELS[entry.kind] ?? "File";
}

/** The real file: the image itself, a Quick Look thumbnail for videos and documents, the Finder icon for the rest. */
export function entryImage(entry: ShelfEntry, thumbnail?: string): Image.ImageLike {
  if (!entry.path) return { source: entry.url ? Icon.Link : Icon.QuestionMarkCircle, tintColor: Muted };
  if (entry.kind === "image") return { source: entry.path, fallback: Icon.Image };
  if (thumbnail) return { source: thumbnail, fallback: Icon.Document };
  return { fileIcon: entry.path };
}

export default function Command() {
  return (
    <DroppyGate scopes={["files"]} kind="grid">
      <BrowseShelf />
    </DroppyGate>
  );
}

function BrowseShelf() {
  const [filter, setFilter] = useState<Filter>("all");
  const { data, isLoading, error, revalidate, mutate } = useCachedPromise(loadShelf, [], {
    keepPreviousData: true,
    onError: (error) => showDroppyFailure(error),
  });
  // Mirrors the notch while open: drops and removals there show up here.
  useLiveRefresh(revalidate, 3000, true, isLoading);

  const shelf = data?.shelf ?? [];
  const tray = data?.tray ?? [];
  const thumbnails = useThumbnails([...shelf, ...tray]);
  const shown = useMemo(
    () => [
      { key: "shelf" as const, title: "Shelf", items: filter === "tray" ? [] : shelf },
      { key: "tray" as const, title: "File Tray", items: filter === "shelf" ? [] : tray },
    ],
    [filter, shelf, tray],
  );
  const isEmpty = shown.every((section) => section.items.length === 0);
  // A failed read with nothing cached says so, instead of looking like an empty shelf.
  const failed = failedWithoutData(error, data !== undefined);
  const clearable = shelf.filter((entry) => !entry.pinned).length;

  const addSelection = async () => {
    const paths = await selectedFinderPaths();
    if (paths.length === 0) {
      await showNoSelectionToast();
      return;
    }
    await withToast({ working: "Adding to Shelf", done: `Added ${plural(paths.length, "File")} to Shelf` }, () =>
      addPathsToDroppy(paths, "shelf"),
    );
    setTimeout(revalidate, 600);
  };

  const remove = async (entry: ShelfEntry) => {
    const place = entry.source === "shelf" ? "Shelf" : "File Tray";
    await withToast({ working: `Removing from ${place}`, done: `Removed from ${place}`, asksInDroppy: true }, () =>
      mutate(tool("shelf_remove_items", { ids: [entry.id] })),
    );
  };

  const clearShelf = async () => {
    await withToast({ working: "Clearing Shelf", done: "Shelf Cleared", asksInDroppy: true }, () =>
      mutate(tool("shelf_clear")),
    );
  };

  // Raycast binds Return and Command-Return to an action panel's first two
  // actions, so these keep their shortcuts only where they come later.
  const generalActions = (slot: "primary" | "later") => (
    <ActionPanel.Section>
      <Action
        title="Add Finder Selection to Shelf"
        icon={tinted(Icon.Plus)}
        shortcut={slot === "later" ? { modifiers: ["cmd", "shift"], key: "a" } : undefined}
        onAction={addSelection}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={slot === "later" ? Keyboard.Shortcut.Common.Refresh : undefined}
        onAction={revalidate}
      />
      <Action
        title="Open in Droppy"
        icon={DroppyIcon}
        shortcut={Keyboard.Shortcut.Common.Open}
        onAction={() => openDroppy()}
      />
    </ActionPanel.Section>
  );

  return (
    <Grid
      isLoading={isLoading}
      columns={5}
      aspectRatio="1"
      fit={Grid.Fit.Contain}
      inset={Grid.Inset.Small}
      searchBarPlaceholder="Search files on the shelf"
      searchBarAccessory={
        <Grid.Dropdown tooltip="Show" value={filter} onChange={(value) => setFilter(value as Filter)}>
          <Grid.Dropdown.Item title="All" value="all" icon={Icon.AppWindowGrid3x3} />
          <Grid.Dropdown.Item title="Shelf" value="shelf" icon={Icon.Tray} />
          <Grid.Dropdown.Item title="File Tray" value="tray" icon={Icon.Layers} />
        </Grid.Dropdown>
      }
    >
      {failed ? (
        <LoadFailure kind="grid" error={error} onRetry={revalidate} title="Couldn't Load Your Shelf" />
      ) : isEmpty && !isLoading ? (
        <Grid.EmptyView
          icon={DroppyIcon}
          title={filter === "tray" ? "Your File Tray Is Empty" : "Your Shelf Is Empty"}
          description={
            filter === "tray"
              ? "Files you put in the floating File Tray show up here."
              : "Drop files on the notch to keep them here, or add what's selected in Finder."
          }
          actions={<ActionPanel>{generalActions("primary")}</ActionPanel>}
        />
      ) : null}
      {shown
        .filter((section) => section.items.length > 0)
        .map((section) => (
          <Grid.Section key={section.key} title={section.title} subtitle={plural(section.items.length, "item")}>
            {section.items.map((entry) => (
              <ShelfItem
                key={`${entry.source}-${entry.id}`}
                entry={entry}
                thumbnail={entry.path ? thumbnails[entry.path] : undefined}
                siblings={section.items}
                clearable={clearable}
                onRemove={remove}
                onClear={clearShelf}
                generalActions={generalActions}
              />
            ))}
          </Grid.Section>
        ))}
    </Grid>
  );
}

function ShelfItem({
  entry,
  thumbnail,
  siblings,
  clearable,
  onRemove,
  onClear,
  generalActions,
}: {
  entry: ShelfEntry;
  thumbnail?: string;
  siblings: ShelfEntry[];
  clearable: number;
  onRemove: (entry: ShelfEntry) => void;
  onClear: () => void;
  generalActions: (slot: "primary" | "later") => ReactNode;
}) {
  const place = entry.source === "shelf" ? "Shelf" : "File Tray";
  const origin = entry.source === "shelf" ? "Shelf" : "File Tray";
  const path = entry.path;
  const allPaths = siblings.map((item) => item.path).filter((item): item is string => !!item);
  const added = parseDate(entry.date ?? undefined);
  // Raycast binds Return and Command-Return to the first two actions, so an
  // action that can land there (a missing file has no open actions) takes no shortcut.
  const opens = !!(path || entry.url);
  const removals = (entry.pinned ? 0 : 1) + (clearable > 0 ? 1 : 0);

  return (
    <Grid.Item
      id={`${entry.source}-${entry.id}`}
      content={{
        value: entryImage(entry, thumbnail),
        tooltip: added ? `${entry.name}\nAdded ${formatFullDate(added)}` : entry.name,
      }}
      title={entry.name}
      subtitle={entrySubtitle(entry)}
      keywords={[KIND_LABELS[entry.kind] ?? entry.kind, entry.url ?? ""].filter(Boolean)}
      accessory={entry.pinned ? { icon: Glyph.pinned, tooltip: "Pinned" } : undefined}
      quickLook={path ? { path, name: entry.name } : undefined}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {path ? <Action.Open title="Open" target={path} icon={Icon.ArrowNe} /> : null}
            {!path && entry.url ? <Action.OpenInBrowser url={entry.url} /> : null}
            {path ? <Action.ShowInFinder path={path} /> : null}
            {path ? <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} /> : null}
            {path ? (
              <Action.CopyToClipboard
                title="Copy File"
                content={{ file: path }}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            ) : null}
            {entry.url ? (
              <Action.CopyToClipboard
                title="Copy Link"
                content={entry.url}
                shortcut={path ? { modifiers: ["cmd", "shift"], key: "l" } : undefined}
              />
            ) : null}
          </ActionPanel.Section>
          {path ? (
            <ActionPanel.Section>
              <Action
                title="Share with Droppy Cloud"
                icon={tinted(Icon.Upload)}
                shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
                onAction={() => shareWithDroppyCloud([path], { hud: false })}
              />
              <Action.Push
                title="Transform…"
                icon={tinted(Icon.Wand)}
                shortcut={{ modifiers: ["cmd"], key: "t" }}
                target={<TransformFiles paths={[path]} origin={origin} />}
              />
              {allPaths.length > 1 ? (
                <Action.Push
                  title={`Transform All in ${place}…`}
                  icon={tinted(Icon.Wand)}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
                  target={<TransformFiles paths={allPaths} origin={origin} />}
                />
              ) : null}
            </ActionPanel.Section>
          ) : null}
          <ActionPanel.Section>
            {!entry.pinned ? (
              <Action
                title={`Remove from ${place}`}
                icon={{ source: Icon.MinusCircle, tintColor: Color.Red }}
                style={Action.Style.Destructive}
                shortcut={opens ? Keyboard.Shortcut.Common.Remove : undefined}
                onAction={() => onRemove(entry)}
              />
            ) : null}
            {clearable > 0 ? (
              <Action
                title="Clear Shelf"
                icon={{ source: Icon.Trash, tintColor: Color.Red }}
                style={Action.Style.Destructive}
                shortcut={opens ? Keyboard.Shortcut.Common.RemoveAll : undefined}
                onAction={onClear}
              />
            ) : null}
          </ActionPanel.Section>
          {generalActions(opens || removals >= 2 ? "later" : "primary")}
        </ActionPanel>
      }
    />
  );
}
