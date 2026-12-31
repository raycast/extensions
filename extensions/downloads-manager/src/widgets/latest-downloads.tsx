import { Action, ActionPanel, getPreferenceValues, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { FSWatcher, watch } from "fs";
import { useEffect, useRef } from "react";
import { downloadsFolder, formatAge, getLatestDownloadsAsync, hasAccessToDownloadsFolder } from "../utils";

// One full page of rows at three-quarter and full width.
const MAX_ITEMS = 9;

type LatestDownload = { path: string; file: string; time: number };

// Never throws: an unreadable folder becomes an empty state.
async function loadLatestDownloads(): Promise<{ readable: boolean; downloads: LatestDownload[] }> {
  if (!hasAccessToDownloadsFolder()) return { readable: false, downloads: [] };
  try {
    const downloads = await getLatestDownloadsAsync(MAX_ITEMS);
    return { readable: true, downloads: downloads.map(({ path, file, time }) => ({ path, file, time })) };
  } catch {
    return { readable: false, downloads: [] };
  }
}

export default function LatestDownloads() {
  // showHiddenFiles is read in utils at module level.
  const { primaryAction = "open" } = getPreferenceValues<Preferences.Widgets.LatestDownloads>();
  const { data, isLoading, revalidate } = useCachedPromise(loadLatestDownloads, []);
  const isLoadingRef = useRef(isLoading);
  const reloadPendingRef = useRef(false);

  // A change seen during a load gets one reload after that load ends.
  useEffect(() => {
    isLoadingRef.current = isLoading;
    if (!isLoading && reloadPendingRef.current) {
      reloadPendingRef.current = false;
      void revalidate();
    }
  }, [isLoading, revalidate]);

  // While the card is shown, reload shortly after the folder changes.
  useEffect(() => {
    let timer: NodeJS.Timeout | undefined;
    let watcher: FSWatcher | undefined;
    const reload = () => {
      if (isLoadingRef.current) reloadPendingRef.current = true;
      else void revalidate();
    };
    try {
      watcher = watch(downloadsFolder, () => {
        clearTimeout(timer);
        timer = setTimeout(reload, 1000);
      });
      watcher.on("error", () => watcher?.close());
    } catch {
      // Without a watcher, the card still reloads each time it is shown.
    }
    return () => {
      clearTimeout(timer);
      watcher?.close();
    };
  }, [revalidate]);

  const openManageDownloads = () => launchCommand({ name: "manage-downloads", type: LaunchType.UserInitiated });

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action title="Open Manage Downloads" icon={Icon.List} onAction={openManageDownloads} />
        </ActionPanel>
      }
    >
      {data?.readable === false ? (
        <Widget.EmptyState title="Can't Read Downloads Folder" subtitle="Open Manage Downloads to check it" />
      ) : (
        <Widget.EmptyState title="No Downloads" subtitle="The downloads folder is empty" />
      )}
      {data?.downloads.map((download) => {
        const age = formatAge(download.time);
        const openAction = <Action.Open title="Open" target={download.path} />;
        const copyAction = <Action.CopyToClipboard title="Copy to Clipboard" content={{ file: download.path }} />;
        return (
          <Widget.List.Item
            key={download.path}
            id={download.path}
            title={download.file}
            icon={{ fileIcon: download.path }}
            accessories={age ? [{ text: age, tooltip: new Date(download.time).toLocaleString() }] : []}
            actions={
              <ActionPanel>
                {primaryAction === "copy" ? copyAction : openAction}
                <Action.ShowInFinder path={download.path} />
                {primaryAction === "copy" ? openAction : copyAction}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
