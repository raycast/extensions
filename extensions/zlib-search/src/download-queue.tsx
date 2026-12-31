import React, { useEffect } from "react";
import {
  ActionPanel,
  Action,
  List,
  Icon,
  Color,
  getPreferenceValues,
  confirmAlert,
  Alert,
} from "@raycast/api";
import { useLocalStorage } from "@raycast/utils";
import {
  QueueItem,
  QUEUE_STORAGE_KEY,
  bookLanguages,
  buildExecEnv,
  downloadWithToast,
  resolveZlibPath,
  runBulkDownload,
  downloadsDir,
} from "./lib/zlib";
import { completedBooks } from "./lib/downloads";
import Downloads from "./downloads";

export default function Command() {
  const prefs = getPreferenceValues<Preferences>();
  const zlibPath = resolveZlibPath(prefs.zlibPath);
  const downloadDir = prefs.downloadDir || "~/Downloads";
  const execEnv = buildExecEnv(prefs.zlibDomain);

  const {
    value: storedQueue = [],
    setValue: setQueue,
    isLoading,
  } = useLocalStorage<QueueItem[]>(QUEUE_STORAGE_KEY, []);

  // A download can finish after the command that started it was closed, so
  // count completed downloads as well as the stored flag.
  const savedAt = completedBooks(downloadsDir());
  const queue = storedQueue.map((item) => ({
    ...item,
    downloaded: item.downloaded || (savedAt.get(item.id) ?? 0) > item.queuedAt,
  }));
  const finishedElsewhere = queue.some(
    (item, i) => item.downloaded !== storedQueue[i].downloaded,
  );

  useEffect(() => {
    if (finishedElsewhere) setQueue(queue);
  }, [finishedElsewhere]);

  const pending = queue.filter((item) => !item.downloaded);
  const downloaded = queue.filter((item) => item.downloaded);

  function markDownloaded(id: string) {
    setQueue(
      queue.map((item) =>
        item.id === id ? { ...item, downloaded: true } : item,
      ),
    );
  }

  async function removeFromQueue(id: string) {
    await setQueue(queue.filter((item) => item.id !== id));
  }

  async function handleDownloadOne(item: QueueItem) {
    if (await downloadWithToast(zlibPath, item, downloadDir, execEnv)) {
      markDownloaded(item.id);
    }
  }

  async function handleDownloadAllPending() {
    if (pending.length === 0) return;

    // Track our own running copy instead of calling markDownloaded (which
    // closes over the `queue` from this render) for every result: since
    // runBulkDownload awaits between items but this function's closure never
    // sees a fresh `queue`, successive markDownloaded calls would each start
    // from the same stale array and overwrite each other's updates.
    let latestQueue = queue;
    await runBulkDownload(pending, {
      zlibPath,
      downloadDir,
      execEnv,
      onEachResult: (result) => {
        if (!result.success) return;
        latestQueue = latestQueue.map((item) =>
          item.id === result.book.id ? { ...item, downloaded: true } : item,
        );
        setQueue(latestQueue);
      },
    });
  }

  async function handleClearDownloaded() {
    if (downloaded.length === 0) return;
    const confirmed = await confirmAlert({
      title: "Clear downloaded books?",
      message: `This removes ${downloaded.length} downloaded book${downloaded.length === 1 ? "" : "s"} from the queue. This doesn't delete the files themselves.`,
      primaryAction: { title: "Clear", style: Alert.ActionStyle.Destructive },
    });
    if (confirmed) {
      await setQueue(queue.filter((item) => !item.downloaded));
    }
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter queued books…">
      {queue.length === 0 ? (
        <List.EmptyView
          icon={Icon.Tray}
          title="Queue is empty"
          description='Add books from "Search Books" with the Add to Queue action.'
          actions={
            <ActionPanel>
              <Action.Push
                title="Show Downloads"
                icon={Icon.List}
                target={<Downloads />}
                shortcut={{
                  macOS: { modifiers: ["cmd"], key: "j" },
                  Windows: { modifiers: ["ctrl"], key: "j" },
                }}
              />
            </ActionPanel>
          }
        />
      ) : (
        <>
          <List.Section title="Queued" subtitle={`${pending.length}`}>
            {pending.map((item) => (
              <List.Item
                key={item.id}
                title={item.name}
                subtitle={item.authors?.join(", ") ?? ""}
                icon={{ source: Icon.Bookmark, tintColor: Color.Blue }}
                accessories={[
                  ...bookLanguages(item).map((name) => ({ tag: name })),
                  item.extension ? { tag: item.extension } : {},
                  item.size ? { text: item.size } : {},
                  item.year ? { text: item.year } : {},
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      title="Download"
                      icon={Icon.Download}
                      onAction={() => handleDownloadOne(item)}
                    />
                    {pending.length > 1 ? (
                      <Action
                        title={`Download All Queued (${pending.length})`}
                        icon={Icon.Tray}
                        shortcut={{
                          macOS: { modifiers: ["cmd", "shift"], key: "d" },
                          Windows: { modifiers: ["ctrl", "shift"], key: "d" },
                        }}
                        onAction={handleDownloadAllPending}
                      />
                    ) : null}
                    {item.url ? (
                      <Action.OpenInBrowser
                        url={item.url}
                        title="Open in Browser"
                      />
                    ) : null}
                    <Action.CopyToClipboard
                      title="Copy to Clipboard"
                      content={item.id}
                    />
                    <Action.Push
                      title="Show Downloads"
                      icon={Icon.List}
                      target={<Downloads />}
                      shortcut={{
                        macOS: { modifiers: ["cmd"], key: "j" },
                        Windows: { modifiers: ["ctrl"], key: "j" },
                      }}
                    />
                    <Action
                      title="Remove from Queue"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={{
                        macOS: { modifiers: ["cmd"], key: "backspace" },
                        Windows: { modifiers: ["ctrl"], key: "backspace" },
                      }}
                      onAction={() => removeFromQueue(item.id)}
                    />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
          <List.Section title="Downloaded" subtitle={`${downloaded.length}`}>
            {downloaded.map((item) => (
              <List.Item
                key={item.id}
                title={item.name}
                subtitle={item.authors?.join(", ") ?? ""}
                icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
                accessories={[
                  { tag: { value: "Downloaded", color: Color.Green } },
                  ...bookLanguages(item).map((name) => ({ tag: name })),
                  item.extension ? { tag: item.extension } : {},
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      title="Download Again"
                      icon={Icon.Download}
                      onAction={() => handleDownloadOne(item)}
                    />
                    {item.url ? (
                      <Action.OpenInBrowser
                        url={item.url}
                        title="Open in Browser"
                      />
                    ) : null}
                    <Action
                      title="Remove from Queue"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={{
                        macOS: { modifiers: ["cmd"], key: "backspace" },
                        Windows: { modifiers: ["ctrl"], key: "backspace" },
                      }}
                      onAction={() => removeFromQueue(item.id)}
                    />
                    <Action
                      title="Clear All Downloaded"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={{
                        macOS: {
                          modifiers: ["cmd", "shift"],
                          key: "backspace",
                        },
                        Windows: {
                          modifiers: ["ctrl", "shift"],
                          key: "backspace",
                        },
                      }}
                      onAction={handleClearDownloaded}
                    />
                    <Action.Push
                      title="Show Downloads"
                      icon={Icon.List}
                      target={<Downloads />}
                      shortcut={{
                        macOS: { modifiers: ["cmd"], key: "j" },
                        Windows: { modifiers: ["ctrl"], key: "j" },
                      }}
                    />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}
