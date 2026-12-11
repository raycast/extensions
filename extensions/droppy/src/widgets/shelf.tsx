import { Action, ActionPanel, Icon, launchCommand, LaunchType, open, showInFinder, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { openDroppy, readJSONResource, widgetDeadline } from "../lib/droppy";
import { formatBytes } from "../lib/format";
import { tinted } from "../lib/theme";
import { widgetProblem } from "../lib/widgets";

const MAX_ITEMS = 12;

/** An item of `droppy://shelf` (FilesMCPCapability.swift, the files_search shape), as Browse Shelf reads it. */
type ShelfEntry = {
  id: string;
  name: string;
  path?: string;
  url?: string;
  kind: string;
  size_bytes?: number;
  pinned?: boolean;
};

const KIND_LABELS: Record<string, string> = {
  image: "Image",
  video: "Video",
  audio: "Audio",
  pdf: "PDF",
  document: "Document",
  folder: "Folder",
};

async function loadShelf(): Promise<ShelfEntry[]> {
  const data = await readJSONResource<{ items?: ShelfEntry[] }>("droppy://shelf", widgetDeadline());
  return (data.items ?? []).slice(0, MAX_ITEMS);
}

function entrySubtitle(entry: ShelfEntry): string {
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

export default function ShelfWidget() {
  const { data, error, isLoading } = useCachedPromise(loadShelf, [], {
    keepPreviousData: true,
    // The empty state shows the failure; a widget never toasts on its own.
    onError: () => undefined,
  });
  // The files last read stay up when a refresh fails; the failure shows only with nothing to show.
  const items = data ?? [];
  const failed = !!error && items.length === 0;

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Tiles}
      actions={
        <ActionPanel>
          <Action
            title="Open Browse Shelf"
            icon={tinted(Icon.Tray)}
            onAction={() => launchCommand({ name: "browse-shelf", type: LaunchType.UserInitiated })}
          />
          <Action title="Open Droppy" icon={Icon.AppWindow} onAction={() => openDroppy()} />
        </ActionPanel>
      }
    >
      {failed ? (
        <Widget.EmptyState title={widgetProblem(error).title} subtitle={widgetProblem(error).subtitle} />
      ) : (
        <Widget.EmptyState title="Your shelf is empty" subtitle="Drop files on the notch to keep them here" />
      )}
      {items.map((entry) => {
        const path = entry.path;
        return (
          <Widget.List.Item
            key={entry.id}
            id={entry.id}
            title={entry.name}
            subtitle={entrySubtitle(entry)}
            icon={path ? { fileIcon: path } : tinted(entry.url ? Icon.Link : Icon.Document)}
            accessories={entry.pinned ? [{ icon: tinted(Icon.Tack), tooltip: "Pinned" }] : undefined}
            actions={
              <ActionPanel>
                {path ? <Action title="Open" icon={Icon.ArrowNe} onAction={() => open(path)} /> : null}
                {!path && entry.url ? (
                  <Action title="Open Link" icon={Icon.Globe} onAction={() => open(entry.url!)} />
                ) : null}
                {path ? <Action title="Show in Finder" icon={Icon.Finder} onAction={() => showInFinder(path)} /> : null}
                <Action
                  title="Open Browse Shelf"
                  icon={tinted(Icon.Tray)}
                  onAction={() => launchCommand({ name: "browse-shelf", type: LaunchType.UserInitiated })}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
