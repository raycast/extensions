import fs from "node:fs";
import { Action, ActionPanel, Color, Icon, Image, Widget } from "@raycast/api";
import { useEffect, useState } from "react";
import { listBackgroundDownloads } from "./lib/background-downloads.js";
import type { Download } from "./lib/download-status.js";
import type { Mark } from "./lib/widget-labels.js";
import { isMac, launchVideoDownloaderCommand, openDownloadedFile } from "./utils.js";

const POLL_MS = 1000;

export type WidgetRows<Row> = { rows: Row[]; isUnreadable?: true };

// Reads the status files, as Download History does, so the first render already
// has its rows. While the card is shown it reads again every second, and renders
// only when a row changed. `toRows` must return plain values.
export function useDownloadRows<Row>(toRows: (downloads: Download[]) => Row[]): WidgetRows<Row> {
  const read = (): WidgetRows<Row> => {
    try {
      return { rows: toRows(listBackgroundDownloads()) };
    } catch {
      return { rows: [], isUnreadable: true };
    }
  };
  const [state, setState] = useState(read);

  useEffect(() => {
    const timer = setInterval(() => {
      const next = read();
      setState((shown) => (JSON.stringify(shown) === JSON.stringify(next) ? shown : next));
    }, POLL_MS);
    return () => clearInterval(timer);
  }, []);

  return state;
}

// A finished download's file, while it's still where it was saved.
export function finishedFile({ state, outputPath }: Download): string | undefined {
  return state === "completed" && outputPath && fs.existsSync(outputPath) ? outputPath : undefined;
}

export const MARK_ICONS: Record<Mark, Image.ImageLike> = {
  video: { source: Icon.Video2, tintColor: Color.SecondaryText },
  audio: { source: Icon.Music, tintColor: Color.SecondaryText },
  missing: { source: Icon.QuestionMarkCircle, tintColor: Color.Orange },
  failed: { source: Icon.XMarkCircle, tintColor: Color.Red },
};

const showInHistory = (batchId?: string) => (
  <Action
    title={batchId ? "Show Batch in Download History" : "Show in Download History"}
    icon={Icon.List}
    onAction={() => launchVideoDownloaderCommand("downloads", batchId ? { batchId } : undefined)}
  />
);

// A download's own actions. Clicking a finished one opens its file, or shows it
// in Finder on an Option-click. Anything else opens Download History, on its
// batch when it has one. Raycast lists the card's actions after these, so
// Download History itself is only there.
type DownloadActionsProps = { file?: string; openTitle?: string; url?: string; batchId?: string };

export function DownloadActions({ file, openTitle = "Open Video", url, batchId }: DownloadActionsProps) {
  const copyUrl = url && <Action.CopyToClipboard title="Copy URL" content={url} />;
  if (!file) {
    return (
      <ActionPanel>
        {showInHistory(batchId)}
        {copyUrl}
      </ActionPanel>
    );
  }
  return (
    <ActionPanel>
      <Action title={openTitle} icon={Icon.Document} onAction={() => openDownloadedFile(file)} />
      <Action.ShowInFinder title={isMac ? "Show in Finder" : "Show in Explorer"} path={file} />
      <Action.CopyToClipboard title="Copy File" content={{ file }} />
      {copyUrl}
    </ActionPanel>
  );
}

// The card's own actions. Raycast heads them with the widget's name, so the
// first section has no title of its own: it holds what a click on the card does,
// which opens the latest finished file, or on an empty card starts a download, as
// its hint says. The extension's other commands follow under its name.
export function CardActions({ rows, isUnreadable, latestFile }: WidgetRows<unknown> & { latestFile?: string }) {
  const isEmpty = rows.length === 0 && !isUnreadable;
  const history = (
    <Action title="Open Download History" icon={Icon.List} onAction={() => launchVideoDownloaderCommand("downloads")} />
  );
  const downloadVideo = (
    <Action title="Download Video" icon={Icon.Download} onAction={() => launchVideoDownloaderCommand("index")} />
  );
  const primary = latestFile ? "latest" : isEmpty ? "download" : "history";
  return (
    <ActionPanel>
      <ActionPanel.Section>
        {primary === "latest" && latestFile && (
          <Action title="Open Latest Download" icon={Icon.Document} onAction={() => openDownloadedFile(latestFile)} />
        )}
        {primary === "download" && downloadVideo}
        {primary === "history" && history}
      </ActionPanel.Section>
      <ActionPanel.Section title="Video Downloader">
        {primary !== "history" && history}
        {primary !== "download" && downloadVideo}
        <Action
          title="Download Batch"
          icon={Icon.PlusTopRightSquare}
          onAction={() => launchVideoDownloaderCommand("download-batch")}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

export function EmptyCard({ title, isUnreadable }: { title: string; isUnreadable?: true }) {
  return isUnreadable ? (
    <Widget.EmptyState title="Can't read your downloads" subtitle="Open Download History to check" />
  ) : (
    <Widget.EmptyState title={title} subtitle="Download Video to start one" />
  );
}
