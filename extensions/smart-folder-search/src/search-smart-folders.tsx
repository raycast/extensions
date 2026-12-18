import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  showToast,
  Toast,
  trash,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { loadDescriptions, removeDescription, SmartFolderForm } from "./smart-folder-form";
import { describeQuery, displayPath, listSmartFolders, recency, searchSmartFolder, SmartFolder } from "./smart-folders";

const pageSize = 100;

export default function Command(props: LaunchProps<{ arguments: Arguments.SearchSmartFolders }>) {
  const wanted = props.arguments.folder?.trim().toLowerCase() ?? "";
  const {
    data: { folders, skipped },
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(listSmartFolders, [], {
    initialData: { folders: [], skipped: [] },
    onData: ({ skipped }) => {
      if (skipped.length === 0) return;
      showToast({
        style: Toast.Style.Failure,
        title: `Skipped ${skipped.length} unreadable smart ${skipped.length === 1 ? "folder" : "folders"}`,
        message: skipped.join(", "),
      });
    },
  });
  const descriptions = useCachedPromise(loadDescriptions, [], { initialData: {} });
  const refresh = () => {
    revalidate();
    descriptions.revalidate();
  };

  async function deleteFolder(folder: SmartFolder) {
    const confirmed = await confirmAlert({
      title: `Delete "${folder.name}"?`,
      message: "The smart folder moves to the Trash. The files it finds are not touched.",
      icon: Icon.Trash,
      primaryAction: { title: "Move to Trash", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    await trash(folder.path);
    await removeDescription(folder.name);
    await showToast({ style: Toast.Style.Success, title: `Moved "${folder.name}" to Trash` });
    refresh();
  }

  const newFolderAction = (
    <Action.Push
      title="New Smart Folder"
      icon={Icon.NewFolder}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<SmartFolderForm onSaved={refresh} />}
    />
  );
  const direct = wanted ? pickFolder(folders, wanted) : undefined;

  if (direct) return <SmartFolderItems folder={direct} />;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter smart folders">
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not read your smart folders"
          description={error.message}
          actions={<ActionPanel>{retryAction(refresh)}</ActionPanel>}
        />
      ) : (
        !isLoading && (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title={skipped.length ? "No readable smart folders" : "No smart folders found in ~/Library/Saved Searches"}
            actions={<ActionPanel>{newFolderAction}</ActionPanel>}
          />
        )
      )}
      {folders.map((folder) => (
        <List.Item
          key={folder.path}
          icon={{ fileIcon: folder.path }}
          title={folder.name}
          subtitle={{ value: descriptions.data[folder.name] ?? describeQuery(folder.query), tooltip: folder.query }}
          actions={
            <ActionPanel>
              <Action.Push
                title="Show Items"
                icon={Icon.List}
                target={<SmartFolderItems folder={folder} navigationTitle={folder.name} />}
              />
              <Action.Open title="Open in Finder" icon={Icon.Finder} target={folder.path} />
              <ActionPanel.Section>
                <Action.Push
                  title="Edit Smart Folder"
                  icon={Icon.Pencil}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  target={
                    <SmartFolderForm folder={folder} description={descriptions.data[folder.name]} onSaved={refresh} />
                  }
                />
                {newFolderAction}
                <Action.CopyToClipboard title="Copy Query" content={folder.query} />
              </ActionPanel.Section>
              <ActionPanel.Section>
                <Action
                  title="Delete Smart Folder"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => deleteFolder(folder)}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function pickFolder(folders: SmartFolder[], wanted: string): SmartFolder | undefined {
  const exact = folders.find((folder) => folder.name.toLowerCase() === wanted);
  if (exact) return exact;
  const matches = folders.filter((folder) => folder.name.toLowerCase().startsWith(wanted));
  return matches.length === 1 ? matches[0] : undefined;
}

function retryAction(onAction: () => void) {
  return (
    <Action
      title="Try Again"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={onAction}
    />
  );
}

function SmartFolderItems({ folder, navigationTitle }: { folder: SmartFolder; navigationTitle?: string }) {
  const [searchText, setSearchText] = useState("");
  const [shown, setShown] = useState(pageSize);
  const {
    data: items,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(searchSmartFolder, [folder], {
    initialData: [],
    keepPreviousData: true,
  });

  const matches = useMemo(() => {
    const terms = searchText.toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return items;
    return items.filter((item) => {
      const name = item.name.toLowerCase();
      return terms.every((term) => name.includes(term));
    });
  }, [items, searchText]);

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      navigationTitle={navigationTitle}
      searchBarPlaceholder={`Search ${folder.name}`}
      onSearchTextChange={(text) => {
        setSearchText(text);
        setShown(pageSize);
      }}
      pagination={{
        pageSize,
        hasMore: shown < matches.length,
        onLoadMore: () => setShown((count) => count + pageSize),
      }}
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={`Could not search ${folder.name}`}
          description={error.message}
          actions={<ActionPanel>{retryAction(revalidate)}</ActionPanel>}
        />
      ) : (
        !isLoading && <List.EmptyView icon={Icon.Document} title="No items" />
      )}
      {matches.slice(0, shown).map((item) => (
        <List.Item
          key={item.path}
          icon={{ fileIcon: item.path }}
          title={item.name}
          subtitle={displayPath(item.path)}
          quickLook={{ path: item.path, name: item.name }}
          accessories={recency(item) ? [{ date: new Date(recency(item)), tooltip: "Last used or modified" }] : []}
          actions={
            <ActionPanel>
              <Action.Open title="Open" target={item.path} />
              <Action.ShowInFinder path={item.path} />
              <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
              <Action.OpenWith path={item.path} shortcut={Keyboard.Shortcut.Common.OpenWith} />
              <Action.CopyToClipboard
                title="Copy File"
                content={{ file: item.path }}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
              <Action.CopyToClipboard
                title="Copy Path"
                content={item.path}
                shortcut={Keyboard.Shortcut.Common.CopyPath}
              />
              <Action
                title="Refresh Results"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
