import fs from "node:fs";
import { Action, ActionPanel, Alert, Icon, Keyboard, List, confirmAlert, open, showHUD } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import {
  cancelBackgroundDownload,
  clearFinishedDownloadStatuses,
  downloadListSignature,
  formatProgressMessage,
  isTerminalState,
  reconcileDownloads,
  removeDownloadStatus,
  type DownloadStatus,
} from "./lib/background.js";
import { isMac, launchVideoDownloaderCommand } from "./utils.js";

function listIcon(status: DownloadStatus): Icon {
  if (!isTerminalState(status.state) && status.cancelRequested) return Icon.XMarkCircle;
  switch (status.state) {
    case "completed":
      return Icon.CheckCircle;
    case "failed":
    case "interrupted":
      return Icon.ExclamationMark;
    case "cancelled":
      return Icon.XMarkCircle;
    case "finalizing":
      return Icon.Hammer;
    case "starting":
      return Icon.Hourglass;
    case "downloading": {
      const progress = status.progress;
      if (progress && progress.totalBytes > 0) {
        const pct = Math.min(100, Math.max(0, progress.percent));
        if (pct >= 87.5) return Icon.CircleProgress100;
        if (pct >= 62.5) return Icon.CircleProgress75;
        if (pct >= 37.5) return Icon.CircleProgress50;
        if (pct >= 12.5) return Icon.CircleProgress25;
        return Icon.CircleProgress25;
      }
      return Icon.Download;
    }
    default:
      return Icon.Download;
  }
}

function stateLabel(status: DownloadStatus): string {
  if (!isTerminalState(status.state) && status.cancelRequested) return "Canceling";
  switch (status.state) {
    case "starting":
      return "Starting";
    case "downloading":
      return "Downloading";
    case "finalizing":
      return "Finalizing";
    case "completed":
      return "Completed";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Canceled";
    case "interrupted":
      return "Interrupted";
    default:
      return status.state;
  }
}

function accessoryText(status: DownloadStatus): string | undefined {
  if (!isTerminalState(status.state) && status.state !== "starting") {
    const progress = status.progress;
    if (progress && progress.totalBytes > 0) {
      const mb = progress.downloadedBytes > 0 ? ` · ${(progress.downloadedBytes / 1024 / 1024).toFixed(1)} MB` : "";
      return `${Math.floor(progress.percent)}%${mb}`;
    }
    return formatProgressMessage(status);
  }
  if (status.error) return status.error.slice(0, 80);
  return undefined;
}

async function confirmRemoveFromList(): Promise<boolean> {
  return confirmAlert({
    title: "Remove from List?",
    message: "This removes the download entry and log from Raycast. Files on disk are not deleted.",
    primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
  });
}

async function confirmClearFinished(): Promise<boolean> {
  return confirmAlert({
    title: "Clear Finished Downloads?",
    message: "This removes all finished entries and their logs from Raycast. Files on disk are not deleted.",
    primaryAction: { title: "Clear", style: Alert.ActionStyle.Destructive },
  });
}

export default function Downloads() {
  const [items, setItems] = useState<DownloadStatus[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const refresh = useCallback(() => {
    const next = reconcileDownloads();
    setItems((prev) => {
      if (downloadListSignature(prev) === downloadListSignature(next)) return prev;
      return next;
    });
    setIsLoading((loading) => (loading ? false : loading));
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => clearInterval(timer);
  }, [refresh]);

  const active = items.filter((i) => !isTerminalState(i.state));
  const finished = items.filter((i) => isTerminalState(i.state));

  const openLog = (status: DownloadStatus) => {
    if (fs.existsSync(status.logPath)) open(status.logPath);
    else showHUD("Log file not found");
  };

  const actions = (status: DownloadStatus) => (
    <ActionPanel>
      <ActionPanel.Section>
        {status.state === "completed" && status.outputPath && fs.existsSync(status.outputPath) ? (
          <>
            <Action.ShowInFinder title={isMac ? "Show in Finder" : "Show in Explorer"} path={status.outputPath} />
            <Action.Open title="Open File" target={status.outputPath} />
          </>
        ) : (
          <>
            <Action title="Open Log File" icon={Icon.Text} onAction={() => openLog(status)} />
            <Action.CopyToClipboard title="Copy URL" content={status.url} shortcut={Keyboard.Shortcut.Common.Copy} />
          </>
        )}
      </ActionPanel.Section>
      <ActionPanel.Section title="Download">
        {!isTerminalState(status.state) && (
          <Action
            title="Cancel Download"
            icon={Icon.XMarkCircle}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() => {
              cancelBackgroundDownload(status.id);
              refresh();
            }}
          />
        )}
        {isTerminalState(status.state) && (
          <Action
            title="Remove from List"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            onAction={async () => {
              if (!(await confirmRemoveFromList())) return;
              removeDownloadStatus(status.id);
              refresh();
            }}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="New Download"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={() => void launchVideoDownloaderCommand("index")}
        />
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={refresh}
        />
        {status.outputPath && (
          <Action.CopyToClipboard
            title="Copy Output Path"
            content={status.outputPath}
            shortcut={Keyboard.Shortcut.Common.CopyPath}
          />
        )}
        <Action.CopyToClipboard title="Copy URL" content={status.url} />
        <Action.OpenInBrowser title="Open URL" url={status.url} shortcut={Keyboard.Shortcut.Common.Open} />
        {status.error && <Action.CopyToClipboard title="Copy Error" content={status.error} />}
        {finished.length > 0 && (
          <Action
            title="Clear Finished Downloads"
            icon={Icon.Trash}
            shortcut={Keyboard.Shortcut.Common.RemoveAll}
            style={Action.Style.Destructive}
            onAction={async () => {
              if (!(await confirmClearFinished())) return;
              clearFinishedDownloadStatuses();
              refresh();
            }}
          />
        )}
      </ActionPanel.Section>
    </ActionPanel>
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search by title or URL...">
      {items.length === 0 && !isLoading ? (
        <List.EmptyView
          title="No Downloads"
          description="Start a download from Download Video. It continues in the background if you close Raycast."
          actions={
            <ActionPanel>
              <Action
                title="New Download"
                icon={Icon.Download}
                shortcut={Keyboard.Shortcut.Common.New}
                onAction={() => void launchVideoDownloaderCommand("index")}
              />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {active.length > 0 && (
            <List.Section title="Active">
              {active.map((status) => (
                <List.Item
                  key={status.id}
                  icon={listIcon(status)}
                  title={status.title}
                  subtitle={status.url}
                  accessories={[{ text: stateLabel(status) }, { text: accessoryText(status) ?? "" }]}
                  actions={actions(status)}
                />
              ))}
            </List.Section>
          )}
          {finished.length > 0 && (
            <List.Section title="Finished">
              {finished.map((status) => (
                <List.Item
                  key={status.id}
                  icon={listIcon(status)}
                  title={status.title}
                  subtitle={status.url}
                  accessories={[{ text: stateLabel(status) }, { text: accessoryText(status) ?? "" }]}
                  actions={actions(status)}
                />
              ))}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
