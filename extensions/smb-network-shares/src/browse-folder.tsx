import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Icon,
  List,
  Toast,
  open,
  showToast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { showFailureToast, useLocalStorage, usePromise } from "@raycast/utils";
import { join } from "path";
import { BrowseIntent } from "./menu-bar-snapshot";
import { ShareDirEntry, ShareSortMode, listShareDirectory } from "./share-dir-listing";
import { smbUrl, unixPath } from "./share-urls";

function commonBrowseActions(intent: BrowseIntent, absRoot: string, entry: ShareDirEntry, refresh: () => void) {
  return (
    <>
      <Action
        title="Copy Smb URL"
        icon={Icon.Link}
        onAction={async () => {
          await Clipboard.copy(smbUrl(intent.hostForUrl, intent.share, entry.relativePath));
          await showToast({ style: Toast.Style.Success, title: "Copied SMB URL" });
        }}
      />
      <Action
        title="Copy Unix Path"
        icon={Icon.Clipboard}
        onAction={async () => {
          await Clipboard.copy(unixPath(intent.volumePath, entry.relativePath));
          await showToast({ style: Toast.Style.Success, title: "Copied path" });
        }}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={refresh}
      />
      <Action.ShowInFinder
        title="Reveal in Finder"
        path={entry.absolutePath}
        shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
      />
      <Action.ShowInFinder
        title="Reveal Current Folder in Finder"
        path={absRoot}
        shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
      />
    </>
  );
}

export function BrowseFolder({ intent, initialSort = "name" }: { intent: BrowseIntent; initialSort?: ShareSortMode }) {
  const { push, pop } = useNavigation();
  const {
    value: savedSort,
    setValue: setSavedSort,
    isLoading: sortLoading,
  } = useLocalStorage<ShareSortMode>("share-folder-sort-mode", initialSort);
  const sortMode = savedSort ?? initialSort;

  const absRoot = intent.relativePath ? join(intent.volumePath, intent.relativePath) : intent.volumePath;
  const {
    data: listing,
    isLoading: loading,
    revalidate: refresh,
  } = usePromise(
    async (volumePath: string, relativePath: string, sort: ShareSortMode) => {
      const startedAt = Date.now();
      try {
        const entries = await listShareDirectory(volumePath, relativePath, sort);
        return { entries, readMs: Date.now() - startedAt };
      } catch (error) {
        await showFailureToast(error, { title: "Could not read folder" });
        return { entries: [] as ShareDirEntry[], readMs: Date.now() - startedAt };
      }
    },
    [intent.volumePath, intent.relativePath, sortMode],
    { execute: !sortLoading },
  );
  const entries = listing?.entries ?? [];
  const readMs = listing?.readMs ?? 0;

  const crumb = intent.relativePath ? `${intent.share}/${intent.relativePath}` : intent.share;

  return (
    <List
      isLoading={loading || sortLoading}
      navigationTitle={`Browse · ${crumb}`}
      searchBarPlaceholder={`Filter in ${intent.share}${readMs ? ` · ${readMs}ms` : ""}`}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Sort folders and files"
          value={sortMode}
          onChange={(value) => {
            void setSavedSort(value as ShareSortMode);
          }}
        >
          <List.Dropdown.Item title="Name" value="name" />
          <List.Dropdown.Item title="Date Modified" value="modified" />
          <List.Dropdown.Item title="Date Created" value="created" />
          <List.Dropdown.Item title="Size" value="size" />
        </List.Dropdown>
      }
    >
      <List.Section title={intent.serverLabel || intent.share} subtitle={absRoot}>
        <List.Item
          title={intent.relativePath ? ".." : "."}
          subtitle={intent.relativePath ? "Parent folder" : "Current folder"}
          icon={intent.relativePath ? Icon.ArrowUp : Icon.Folder}
          actions={
            <ActionPanel>
              {intent.relativePath ? (
                <Action
                  title="Go up"
                  icon={Icon.ArrowUp}
                  onAction={() => {
                    const parts = intent.relativePath.split("/").filter(Boolean);
                    parts.pop();
                    push(<BrowseFolder intent={{ ...intent, relativePath: parts.join("/") }} initialSort={sortMode} />);
                  }}
                />
              ) : null}
              <Action.ShowInFinder
                title="Reveal Current Folder in Finder"
                path={absRoot}
                shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
              />
              {intent.relativePath ? <Action title="Back" icon={Icon.ArrowLeft} onAction={pop} /> : null}
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => void refresh()}
              />
            </ActionPanel>
          }
        />
        {entries.map((e) => (
          <List.Item
            key={e.relativePath}
            title={e.name}
            icon={e.isDirectory ? Icon.Folder : Icon.Document}
            accessories={e.isDirectory ? [{ tag: { value: "Folder", color: Color.Blue } }] : []}
            actions={
              <ActionPanel>
                {e.isDirectory ? (
                  <Action
                    title="Enter Folder"
                    icon={Icon.ArrowRight}
                    onAction={() =>
                      push(<BrowseFolder intent={{ ...intent, relativePath: e.relativePath }} initialSort={sortMode} />)
                    }
                  />
                ) : (
                  <Action title="Open File" icon={Icon.Document} onAction={() => open(e.absolutePath)} />
                )}
                {commonBrowseActions(intent, absRoot, e, () => void refresh())}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
