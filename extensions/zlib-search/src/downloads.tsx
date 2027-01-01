import React, { useEffect, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  showToast,
} from "@raycast/api";
import {
  Download,
  cancelDownload,
  clearFinished,
  listDownloads,
  removeDownload,
} from "./lib/downloads";
import { downloadsDir } from "./lib/zlib";

const REFRESH_MS = 1000;

function progressIcon(download: Download) {
  if (download.status === "waiting") return Icon.Clock;
  const percent = download.percent ?? 0;
  const source =
    percent >= 75
      ? Icon.CircleProgress75
      : percent >= 50
        ? Icon.CircleProgress50
        : percent >= 25
          ? Icon.CircleProgress25
          : Icon.CircleProgress;
  return { source, tintColor: Color.Blue };
}

function progressText(download: Download) {
  if (download.status === "waiting") return "Waiting";
  if (download.percent === undefined) {
    return download.transferred ?? "Starting…";
  }
  return `${download.percent}% · ${download.transferred}`;
}

export default function Command() {
  const dir = downloadsDir();
  const [downloads, setDownloads] = useState(() => listDownloads(dir));
  const refresh = () => setDownloads(listDownloads(dir));

  useEffect(() => {
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  const inProgress = downloads
    .filter((d) => d.status === "downloading" || d.status === "waiting")
    .reverse();
  const completed = downloads.filter((d) => d.status === "completed");
  const failed = downloads.filter(
    (d) => d.status === "failed" || d.status === "cancelled",
  );

  function remove(key: string) {
    removeDownload(dir, key);
    refresh();
  }

  async function clearAll() {
    const confirmed = await confirmAlert({
      title: "Clear finished downloads?",
      message:
        "This removes all completed and failed downloads from this list. It doesn't delete the files themselves.",
      primaryAction: { title: "Clear", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    clearFinished(dir);
    refresh();
  }

  // Keep these first where there is nothing else to open: ⏎ and ⌘⏎ run the
  // first two actions, which must never cancel or remove anything.
  const copyActions = (download: Download) => (
    <>
      <Action.CopyToClipboard title="Copy Title" content={download.name} />
      <Action.CopyToClipboard title="Copy Book Id" content={download.bookId} />
    </>
  );

  const finishedActions = (download: Download) => (
    <ActionPanel.Section>
      <Action
        title="Remove from List"
        icon={Icon.Trash}
        style={Action.Style.Destructive}
        shortcut={{
          macOS: { modifiers: ["cmd"], key: "backspace" },
          Windows: { modifiers: ["ctrl"], key: "backspace" },
        }}
        onAction={() => remove(download.key)}
      />
      <Action
        title="Clear Finished"
        icon={Icon.Trash}
        style={Action.Style.Destructive}
        shortcut={{
          macOS: { modifiers: ["cmd", "shift"], key: "backspace" },
          Windows: { modifiers: ["ctrl", "shift"], key: "backspace" },
        }}
        onAction={clearAll}
      />
    </ActionPanel.Section>
  );

  return (
    <List searchBarPlaceholder="Filter downloads…">
      <List.EmptyView
        icon={Icon.Download}
        title="No downloads yet"
        description="Books you download will show up here."
      />
      <List.Section title="In Progress" subtitle={`${inProgress.length}`}>
        {inProgress.map((download) => (
          <List.Item
            key={download.key}
            icon={progressIcon(download)}
            title={download.name}
            subtitle={download.authors?.join(", ") ?? ""}
            accessories={[{ text: progressText(download) }]}
            actions={
              <ActionPanel>
                {copyActions(download)}
                <Action
                  title="Cancel Download"
                  icon={Icon.XMarkCircle}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={async () => {
                    if (!cancelDownload(dir, download.key)) {
                      await showToast({
                        style: Toast.Style.Failure,
                        title: "Couldn't cancel",
                        message: "The download process couldn't be checked.",
                      });
                    }
                    refresh();
                  }}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Completed" subtitle={`${completed.length}`}>
        {completed.map((download) => (
          <List.Item
            key={download.key}
            icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
            title={download.name}
            subtitle={download.authors?.join(", ") ?? ""}
            accessories={[
              download.extension ? { tag: download.extension } : {},
              download.size ? { text: download.size } : {},
              download.finishedAt
                ? { date: new Date(download.finishedAt) }
                : {},
            ]}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  {download.path ? (
                    <>
                      <Action.Open title="Open File" target={download.path} />
                      <Action.ShowInFinder path={download.path} />
                      <Action.CopyToClipboard
                        title="Copy File Path"
                        content={download.path}
                      />
                    </>
                  ) : null}
                </ActionPanel.Section>
                {finishedActions(download)}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Failed" subtitle={`${failed.length}`}>
        {failed.map((download) => (
          <List.Item
            key={download.key}
            icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
            title={download.name}
            subtitle={
              download.status === "cancelled" ? "Canceled" : download.error
            }
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  {download.error ? (
                    <Action.CopyToClipboard
                      title="Copy Error"
                      content={download.error}
                    />
                  ) : null}
                  {copyActions(download)}
                </ActionPanel.Section>
                {finishedActions(download)}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
