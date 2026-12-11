import {
  Action,
  ActionPanel,
  Clipboard,
  getDefaultApplication,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { readdir, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { useMemo, useState } from "react";
import { SortSubmenu } from "./sort-submenu.js";
import { AUDIO_FILE_EXTENSIONS } from "../lib/project-scanner.js";
import { compareBySort, DEFAULT_PROJECT_SORT, type ProjectSort } from "../lib/project-search.js";
import { formatFileSize, openProject } from "../utils.js";

const IS_WINDOWS = process.platform === "win32";

async function safeGetDefaultApplication(path: string) {
  return getDefaultApplication(path).catch(() => undefined);
}

type ContentEntry = {
  id: string;
  name: string;
  path: string;
  isDirectory: boolean;
  extension: string;
  size: number;
  modifiedAt: number;
};

async function listDirectoryContents(directory: string): Promise<ContentEntry[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const visible = entries.filter(({ name }) => name !== ".DS_Store" && !name.startsWith("._"));
  const items = await Promise.all(
    visible.map(async (entry): Promise<ContentEntry | null> => {
      const path = join(directory, entry.name);
      const info = await stat(path).catch(() => undefined);
      if (!info) return null;
      const isDirectory = info.isDirectory();
      return {
        id: path,
        name: entry.name,
        path,
        isDirectory,
        extension: isDirectory ? "" : extname(entry.name).toLowerCase(),
        size: info.size,
        modifiedAt: info.mtimeMs,
      };
    }),
  );
  return items.filter((item): item is ContentEntry => item !== null);
}

async function runAction(action: () => Promise<void>, failure: string, success?: string) {
  try {
    await action();
    if (success) await showToast({ style: Toast.Style.Success, title: success });
  } catch (error) {
    await showFailureToast(error, { title: failure });
  }
}

export function ProjectContents({ directory, title }: { directory: string; title: string }) {
  const [sort, setSort] = useState<ProjectSort>(DEFAULT_PROJECT_SORT);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const { data, isLoading, error, revalidate } = usePromise(listDirectoryContents, [directory]);

  const sortedEntries = useMemo(() => {
    const entries = data ?? [];
    const folders = entries.filter((entry) => entry.isDirectory).toSorted((a, b) => compareBySort(a, b, sort));
    const files = entries.filter((entry) => !entry.isDirectory).toSorted((a, b) => compareBySort(a, b, sort));
    return { folders, files };
  }, [data, sort]);

  const selectedFile = useMemo(() => {
    const allEntries = [...sortedEntries.folders, ...sortedEntries.files];
    const selected = allEntries.find((entry) => entry.id === selectedItemId) ?? allEntries[0];
    return selected && !selected.isDirectory ? selected : undefined;
  }, [sortedEntries, selectedItemId]);

  const { data: defaultApp } = usePromise(safeGetDefaultApplication, [selectedFile?.path ?? ""], {
    execute: selectedFile !== undefined,
  });

  const refresh = (
    <Action
      title="Refresh Contents"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  const renderEntry = (entry: ContentEntry) => {
    const isFlp = !entry.isDirectory && entry.extension === ".flp";
    const isAudio = !entry.isDirectory && AUDIO_FILE_EXTENSIONS.has(entry.extension);
    const resolvedDefaultApp = entry.id === selectedFile?.id ? defaultApp : undefined;
    const openDefaultTitle = resolvedDefaultApp ? `Open in ${resolvedDefaultApp.name}` : "Open in Default App";
    const openDefaultIcon = resolvedDefaultApp ? { fileIcon: resolvedDefaultApp.path } : Icon.AppWindow;

    return (
      <List.Item
        key={entry.id}
        id={entry.id}
        title={entry.name}
        icon={{ fileIcon: entry.path }}
        quickLook={entry.isDirectory ? undefined : { path: entry.path, name: entry.name }}
        accessories={[
          ...(entry.isDirectory ? [] : [{ text: formatFileSize(entry.size) }]),
          { date: new Date(entry.modifiedAt) },
        ]}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              {entry.isDirectory ? (
                <>
                  <Action.Push
                    title="Open Directory"
                    icon={Icon.Folder}
                    target={<ProjectContents directory={entry.path} title={entry.name} />}
                  />
                  <Action.Open title={IS_WINDOWS ? "Open in Explorer" : "Open in Finder"} target={entry.path} />
                </>
              ) : isFlp ? (
                <>
                  <Action
                    title="Open Project"
                    icon="fl-studio.png"
                    onAction={() => runAction(() => openProject(entry.path), "Could not open project")}
                  />
                  <Action
                    title="Copy File"
                    icon={Icon.Clipboard}
                    onAction={() =>
                      runAction(() => Clipboard.copy({ file: entry.path }), "Could not copy file", "Copied file")
                    }
                  />
                  <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
                </>
              ) : isAudio ? (
                <>
                  <Action
                    title="Copy File"
                    icon={Icon.Clipboard}
                    onAction={() =>
                      runAction(() => Clipboard.copy({ file: entry.path }), "Could not copy file", "Copied file")
                    }
                  />
                  <Action.Open title={openDefaultTitle} icon={openDefaultIcon} target={entry.path} />
                  <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
                </>
              ) : (
                <>
                  <Action.Open title={openDefaultTitle} icon={openDefaultIcon} target={entry.path} />
                  <Action
                    title="Copy File"
                    icon={Icon.Clipboard}
                    onAction={() =>
                      runAction(() => Clipboard.copy({ file: entry.path }), "Could not copy file", "Copied file")
                    }
                  />
                  <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
                </>
              )}
            </ActionPanel.Section>
            <ActionPanel.Section title="File">
              {!entry.isDirectory && <Action.OpenWith path={entry.path} shortcut={Keyboard.Shortcut.Common.OpenWith} />}
              <Action.ShowInFinder path={entry.path} title={IS_WINDOWS ? "Show in Explorer" : "Show in Finder"} />
              <Action.CopyToClipboard title="Copy Path" content={entry.path} />
            </ActionPanel.Section>
            <ActionPanel.Section title="View">
              <SortSubmenu sort={sort} onChange={setSort} />
              {refresh}
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  };

  const hasEntries = sortedEntries.folders.length > 0 || sortedEntries.files.length > 0;

  return (
    <List
      isLoading={isLoading}
      navigationTitle={title}
      searchBarPlaceholder={`Search ${title}`}
      onSelectionChange={setSelectedItemId}
    >
      {!isLoading && (error || !hasEntries) && (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.Folder}
          title={error ? "Could not read folder" : "Folder is empty"}
          description={error ? error.message : directory}
          actions={
            <ActionPanel>
              {refresh}
              <Action.ShowInFinder path={directory} title={IS_WINDOWS ? "Show in Explorer" : "Show in Finder"} />
            </ActionPanel>
          }
        />
      )}
      {sortedEntries.folders.length > 0 && (
        <List.Section title="Folders" subtitle={String(sortedEntries.folders.length)}>
          {sortedEntries.folders.map(renderEntry)}
        </List.Section>
      )}
      {sortedEntries.files.length > 0 && (
        <List.Section title="Files" subtitle={String(sortedEntries.files.length)}>
          {sortedEntries.files.map(renderEntry)}
        </List.Section>
      )}
    </List>
  );
}
