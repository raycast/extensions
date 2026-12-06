import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { lstat } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { tildePath } from "../../lib/actions/paths";
import { IMAGE_EXTENSIONS } from "../../lib/apps/catalog";
import { extensionOf } from "../../lib/filesystem/names";
import { formatBytes } from "../../lib/archive/entries";

interface Entry {
  path: string;
  isDir: boolean;
  size: number;
  modified: Date;
}

async function load(paths: string[]): Promise<Entry[]> {
  return Promise.all(
    paths.map(async (path) => {
      const s = await lstat(path).catch(() => undefined);
      return { path, isDir: Boolean(s?.isDirectory()), size: s?.size ?? 0, modified: s?.mtime ?? new Date(0) };
    }),
  );
}

const previewable = (p: string) => IMAGE_EXTENSIONS.has(extensionOf(basename(p))) && extensionOf(basename(p)) !== "psd";

/**
 * Quick Look for the Finder selection, inside Raycast. Enter (or ⌘Y) opens Raycast's Quick Look
 * panel, which previews PDFs, images, video, documents and folders; ↑ and ↓ move through the items.
 */
export function QuickLookView({ paths }: { paths: string[] }) {
  const { data, isLoading } = usePromise(load, [paths]);
  const entries = data ?? paths.map((path) => ({ path, isDir: false, size: 0, modified: new Date(0) }));
  return (
    <List
      isLoading={isLoading}
      navigationTitle="Quick Look"
      searchBarPlaceholder={`Quick Look · ${paths.length === 1 ? basename(paths[0]) : `${paths.length} items`}`}
      isShowingDetail
    >
      {entries.map((e) => (
        <List.Item
          key={e.path}
          title={basename(e.path)}
          icon={{ fileIcon: e.path }}
          quickLook={{ path: e.path, name: basename(e.path) }}
          detail={
            <List.Item.Detail
              markdown={previewable(e.path) ? `![${basename(e.path)}](${encodeURI(`file://${e.path}`)})` : undefined}
              metadata={
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.Label title="Name" text={basename(e.path)} />
                  <List.Item.Detail.Metadata.Label title="Where" text={tildePath(dirname(e.path))} />
                  <List.Item.Detail.Metadata.Label
                    title="Kind"
                    text={e.isDir ? "Folder" : extensionOf(basename(e.path)).toUpperCase() || "File"}
                  />
                  {!e.isDir && <List.Item.Detail.Metadata.Label title="Size" text={formatBytes(e.size)} />}
                  <List.Item.Detail.Metadata.Label title="Modified" text={e.modified.toLocaleString()} />
                  <List.Item.Detail.Metadata.Separator />
                  <List.Item.Detail.Metadata.Label title="Preview" text="Press ↵ or ⌘Y" />
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={
            <ActionPanel>
              <Action.ToggleQuickLook title="Quick Look" icon={Icon.Eye} />
              <Action.Open title="Open" target={e.path} icon={Icon.ArrowNe} shortcut={Keyboard.Shortcut.Common.Open} />
              <Action.ShowInFinder path={e.path} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} />
              <Action.CopyToClipboard title="Copy Path" content={e.path} shortcut={Keyboard.Shortcut.Common.Copy} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
