import fs from "node:fs";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  List,
  confirmAlert,
  open,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, useCachedState } from "@raycast/utils";
import { isTerminal } from "@chrismessina/raycast-downloader";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  cancelBackgroundDownload,
  clearFinishedBackgroundDownloads,
  listBackgroundDownloads,
  readBackgroundDownload,
  removeBackgroundDownload,
} from "./lib/background-downloads.js";
import {
  downloadListSignature,
  downloadMeta,
  failureText,
  isUntracked,
  listProgressText,
  progressPercent,
  siteName,
  type Download,
} from "./lib/download-status.js";
import { retryDownloads } from "./lib/batch-start.js";
import { convertWithMediaConverter } from "./lib/media-converter.js";
import {
  activeOrder,
  batchProgress,
  batchName,
  batchTitle,
  launchedBatch,
  openTitle,
  byBatchIndex,
  cancelAllQuestion,
  cancelOutcome,
  formatTag,
  isQueued,
  playlistAccessory,
  plural,
  retryOutcome,
  rowKeywords,
  stateLabel,
} from "./lib/history-labels.js";
import { copyToClipboardAction, failToast, isMac, launchVideoDownloaderCommand } from "./utils.js";
import { subtitleBase, subtitleLanguageName, subtitleTags } from "./lib/subtitles.js";
import { DownloadDetail } from "./download-detail.js";
import { downloadSubtitles, savedSubtitleCodes } from "./subtitles.js";
import { useThumbnails } from "./thumbnails.js";
import { LazySubtitleSubmenu, OpenSubtitlesSubmenu, languageColor } from "./subtitle-actions.js";

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const copyErrorAction = (text: string) => copyToClipboardAction("Copy Error", text);

function listIcon(status: Download, canceling: boolean): Icon {
  if (!isTerminal(status.state) && canceling) return Icon.XMarkCircle;
  switch (status.state) {
    case "completed":
      return Icon.CheckCircle;
    case "failed":
      return Icon.ExclamationMark;
    case "cancelled":
      return isUntracked(status) ? Icon.ExclamationMark : Icon.XMarkCircle;
    case "finalizing":
      return Icon.Hammer;
    case "starting":
      return isQueued(status) ? Icon.Clock : Icon.Hourglass;
    case "downloading": {
      const pct = progressPercent(status);
      if (pct === undefined) return Icon.Download;
      if (pct >= 87.5) return Icon.CircleProgress100;
      if (pct >= 62.5) return Icon.CircleProgress75;
      if (pct >= 37.5) return Icon.CircleProgress50;
      return Icon.CircleProgress25;
    }
    default:
      return Icon.Download;
  }
}

// The finished video a row's subtitles go with. A playlist row keeps only its
// last file, which the URL's subtitles may not belong to, so it has none.
function rowSubtitles(status: Download): { base: string; codes: string[] } | undefined {
  if (status.state !== "completed" || !status.outputPath || (status.itemCount ?? 1) > 1) return undefined;
  if (!fs.existsSync(status.outputPath)) return undefined;
  const base = subtitleBase(status.outputPath);
  return { base, codes: savedSubtitleCodes(base) };
}

// A colored tag per saved language, then one that counts and names the rest.
function subtitleAccessories(codes: string[]): List.Item.Accessory[] {
  const { shown, rest } = subtitleTags(codes);
  return [
    ...shown.map(({ code, label }) => ({
      tag: { value: label, color: languageColor(code) },
      tooltip: `${subtitleLanguageName(code)} subtitles`,
    })),
    ...(rest.length > 0 ? [{ tag: `+${rest.length}`, tooltip: rest.map(subtitleLanguageName).join("\n") }] : []),
  ];
}

function accessoryText(status: Download): string | undefined {
  if (!isTerminal(status.state)) return status.state === "starting" ? undefined : listProgressText(status);
  return failureText(status)?.slice(0, 80);
}

async function confirmRemoveFromHistory(): Promise<boolean> {
  return confirmAlert({
    title: "Remove from History?",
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

async function confirmCancelAll(active: Download[]): Promise<boolean> {
  return confirmAlert({
    ...cancelAllQuestion(active),
    primaryAction: { title: "Cancel All", style: Alert.ActionStyle.Destructive },
    dismissAction: { title: "Keep Going" },
  });
}

// Opened from Download Video's form, New Download goes back to that form
// instead of opening a second one. With a batchId, only that batch's rows show
// until Show All Downloads.
// The dropdown value for every download. Batch ids are UUIDs, which never start with "-".
const ALL_DOWNLOADS = "-all";

export default function Downloads({
  onNewDownload,
  batchId,
  launchContext,
}: {
  onNewDownload?: () => void;
  batchId?: string;
  launchContext?: { batchId?: unknown };
}) {
  const newDownload = onNewDownload ?? (() => void launchVideoDownloaderCommand("index"));
  const [items, setItems] = useState<Download[]>([]);
  // Raycast renders every row's sidebar, so only the selected one reads its file.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showDetail, setShowDetail] = useCachedState("show-detail-downloads", true);
  const [isLoading, setIsLoading] = useState(true);
  const [canceling, setCanceling] = useState<ReadonlySet<string>>(new Set());
  const openedBatch = batchId ?? launchedBatch(launchContext);
  const [batchFilter, setBatchFilter] = useState(openedBatch);
  const retryingRef = useRef(new Set<string>());
  const isCancelingAllRef = useRef(false);

  // What the rows showed after the last poll, so a poll that changes nothing
  // visible does not re-render. A finished file that was moved or deleted
  // changes the row's actions, so whether each file exists is part of it, and
  // so are the subtitles saved beside it.
  const signatureRef = useRef<string | undefined>(undefined);

  const refresh = useCallback(() => {
    const next = listBackgroundDownloads();
    const files = next.map((s) => (s.state === "completed" && s.outputPath && fs.existsSync(s.outputPath) ? 1 : 0));
    const subtitles = next.map((s) => rowSubtitles(s)?.codes.join(",") ?? "");
    const signature = `${downloadListSignature(next)}#${files.join("")}#${subtitles.join("|")}`;
    if (signature !== signatureRef.current) {
      signatureRef.current = signature;
      setItems(next);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => clearInterval(timer);
  }, [refresh]);

  useThumbnails(items, isLoading);

  const rows = batchFilter ? items.filter((i) => downloadMeta(i).batch?.id === batchFilter) : items;
  const openedRows = openedBatch ? items.filter((i) => downloadMeta(i).batch?.id === openedBatch) : [];
  const openedBatchName = openedRows.length > 0 ? batchName(openedRows) : "This Batch";
  const active = activeOrder(rows.filter((i) => !isTerminal(i.state)));
  const finished = rows.filter((i) => isTerminal(i.state));
  // Cancel All covers downloads outside the batch on screen too.
  const canCancelAll = items.filter((i) => !isTerminal(i.state)).length > 1;
  const progress = batchProgress(rows);
  const failedInBatch = batchFilter && progress.finished ? progress.failed : [];

  const openLog = (status: Download) => {
    if (fs.existsSync(status.stderrPath)) open(status.stderrPath);
    else showHUD("Log file not found");
  };

  const markCanceling = (ids: string[]) => setCanceling((current) => new Set([...current, ...ids]));
  const unmarkCanceling = (ids: string[]) =>
    setCanceling((current) => new Set([...current].filter((id) => !ids.includes(id))));

  const cancel = async (status: Download) => {
    if (canceling.has(status.id)) return;
    markCanceling([status.id]);
    const stopped = await cancelBackgroundDownload(status.id);
    unmarkCanceling([status.id]);
    refresh();
    if (!stopped) {
      const message = "The download could not be stopped and is still running.";
      await showFailureToast(message, {
        title: "Could Not Cancel Download",
        primaryAction: copyErrorAction(message),
      });
    }
  };

  const cancelActive = async () => {
    const listActive = () => listBackgroundDownloads().filter((i) => !isTerminal(i.state));
    const listed = listActive();
    if (listed.length > 0 && !(await confirmCancelAll(listed))) return;
    const downloads = listActive();
    if (downloads.length === 0) {
      await showToast({ style: Toast.Style.Success, title: "No Downloads to Cancel" });
      return;
    }

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Canceling ${plural(downloads.length, "Download")}`,
    });
    const results: { download: Download; after?: Download; stopped: boolean }[] = [];
    const cancelOne = async (download: Download) => {
      const stopped = await cancelBackgroundDownload(download.id).catch(() => false);
      results.push({ download, after: readBackgroundDownload(download.id), stopped });
      toast.message = `${results.length} of ${downloads.length}`;
    };

    const ids = downloads.map(({ id }) => id);
    markCanceling(ids);
    try {
      // Waiting ones first, or each slot a running one frees would start another.
      await Promise.all(downloads.filter(isQueued).map(cancelOne));
      await Promise.all(downloads.filter((download) => !isQueued(download)).map(cancelOne));
    } finally {
      unmarkCanceling(ids);
    }
    const { title, message, problems } = cancelOutcome(results);
    if (problems) {
      failToast(toast, { title, message: message || problems, primaryAction: copyErrorAction(problems) });
      return;
    }
    toast.style = Toast.Style.Success;
    toast.title = title;
    toast.message = message;
  };

  const cancelAll = async () => {
    if (isCancelingAllRef.current) return;
    isCancelingAllRef.current = true;
    try {
      await cancelActive();
    } catch (error) {
      await showFailureToast(error, {
        title: "Could Not Cancel Downloads",
        primaryAction: copyErrorAction(errorText(error)),
      });
    } finally {
      isCancelingAllRef.current = false;
      refresh();
    }
  };

  const retry = async (statuses: Download[]) => {
    // retryDownloads skips a row from outside a batch without saying so.
    const retried = statuses
      .filter((status) => downloadMeta(status).batch && !retryingRef.current.has(status.id))
      .sort(byBatchIndex);
    if (retried.length === 0) return;
    for (const { id } of retried) retryingRef.current.add(id);
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: `Starting ${plural(retried.length, "Download")}`,
      });
      const result = await retryDownloads(retried);
      const { title, message, problems } = retryOutcome(retried, result);
      if (result.failed.length > 0 || result.started.length === 0) {
        await showFailureToast(message || problems, { title, primaryAction: copyErrorAction(problems) });
      } else {
        toast.style = Toast.Style.Success;
        toast.title = title;
        toast.message = message;
        // Another retry's toast may have replaced this one.
        await toast.show().catch(() => undefined);
      }
    } catch (error) {
      await showFailureToast(error, {
        title: `Could Not Start ${plural(retried.length, "Download")}`,
        primaryAction: copyErrorAction(errorText(error)),
      });
    } finally {
      for (const { id } of retried) retryingRef.current.delete(id);
      refresh();
    }
  };

  const showAllAction = batchFilter && (
    <Action title="Show All Downloads" icon={Icon.List} onAction={() => setBatchFilter(undefined)} />
  );

  const actions = (status: Download, url: string, title: string) => {
    const { batch } = downloadMeta(status);
    const terminal = isTerminal(status.state);
    const outputPath = status.outputPath;
    const fileReady = status.state === "completed" && !!outputPath && fs.existsSync(outputPath);
    const fileMissing = status.state === "completed" && !fileReady;
    // Whether Remove or Cancel sits in the destructive section at the end.
    const removesLast = !terminal || fileMissing;
    const canDownloadAgain = fileMissing && !!url;
    // A download that is no longer tracked may still be writing the file.
    const canRetry = batch && terminal && status.state !== "completed" && !isUntracked(status);
    const subtitles = rowSubtitles(status);
    // One ternary, as both have the same shortcut and never show together.
    const removeOrCancel = terminal ? (
      <Action
        title="Remove from History"
        icon={Icon.Trash}
        shortcut={Keyboard.Shortcut.Common.Remove}
        style={Action.Style.Destructive}
        onAction={async () => {
          if (!(await confirmRemoveFromHistory())) return;
          try {
            if (!removeBackgroundDownload(status.id)) {
              throw new Error("This download is active again, so it stays in the list.");
            }
            await showToast({ style: Toast.Style.Success, title: "Removed from History" });
          } catch (error) {
            await showFailureToast(error, {
              title: "Could Not Remove Download",
              primaryAction: copyErrorAction(errorText(error)),
            });
          }
          refresh();
        }}
      />
    ) : (
      <Action
        title="Cancel Download"
        icon={Icon.XMarkCircle}
        shortcut={Keyboard.Shortcut.Common.Remove}
        style={Action.Style.Destructive}
        onAction={() => cancel(status)}
      />
    );
    return (
      <ActionPanel>
        <ActionPanel.Section>
          {failedInBatch.length > 0 && (
            <Action title="Retry Failed Downloads" icon={Icon.ArrowClockwise} onAction={() => retry(failedInBatch)} />
          )}
          {canRetry && <Action title="Retry Download" icon={Icon.ArrowClockwise} onAction={() => retry([status])} />}
          {canDownloadAgain && (
            <Action
              title="Download Again"
              icon={Icon.Download}
              onAction={() => (batch ? retry([status]) : launchVideoDownloaderCommand("index", { url }))}
            />
          )}
          {fileReady && outputPath ? (
            <>
              <Action.ShowInFinder title={isMac ? "Show in Finder" : "Show in Explorer"} path={outputPath} />
              <Action.Open title={openTitle(status)} target={outputPath} />
              {subtitles && subtitles.codes.length > 0 && <OpenSubtitlesSubmenu {...subtitles} />}
              {url && subtitles && (
                <LazySubtitleSubmenu
                  url={url}
                  batch={batch}
                  saved={subtitles.codes}
                  onPick={(video, choice) =>
                    downloadSubtitles({
                      video,
                      url,
                      batch,
                      choice,
                      name: title,
                      base: subtitles.base,
                    })
                  }
                />
              )}
              <Action
                title="Convert with Media Converter"
                icon={Icon.Switch}
                onAction={() => convertWithMediaConverter(outputPath)}
              />
            </>
          ) : (
            <>
              {!isQueued(status) && <Action title="Open Log File" icon={Icon.Text} onAction={() => openLog(status)} />}
              {batch && status.error && <Action.CopyToClipboard title="Copy Error" content={status.error.message} />}
              {url && (
                <Action.CopyToClipboard title="Copy URL" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />
              )}
            </>
          )}
          {showAllAction}
        </ActionPanel.Section>
        {!removesLast && <ActionPanel.Section title="Download">{removeOrCancel}</ActionPanel.Section>}
        <ActionPanel.Section title="View">
          <Action
            title={showDetail ? "Hide Sidebar" : "Show Sidebar"}
            icon={Icon.AppWindowSidebarRight}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "d" },
              Windows: { modifiers: ["ctrl", "shift"], key: "d" },
            }}
            onAction={() => setShowDetail((shown) => !shown)}
          />
        </ActionPanel.Section>
        <ActionPanel.Section>
          <Action
            title="New Download"
            icon={Icon.Plus}
            shortcut={Keyboard.Shortcut.Common.New}
            onAction={newDownload}
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={refresh}
          />
          {status.outputPath && (
            <Action.CopyToClipboard
              title="Copy File Path"
              content={status.outputPath}
              shortcut={Keyboard.Shortcut.Common.CopyPath}
            />
          )}
          {/* Rows without a file offer Copy URL, with its shortcut, in the first section. */}
          {fileReady && url && <Action.CopyToClipboard title="Copy URL" content={url} />}
          {url && <Action.OpenInBrowser title="Open URL" url={url} shortcut={Keyboard.Shortcut.Common.Open} />}
          {!batch && status.error && <Action.CopyToClipboard title="Copy Error" content={status.error.message} />}
          {/* It clears every finished download, so not while only a batch shows. */}
          {!batchFilter && finished.length > 0 && (
            <Action
              title="Clear Finished Downloads"
              icon={Icon.Trash}
              shortcut={Keyboard.Shortcut.Common.RemoveAll}
              style={Action.Style.Destructive}
              onAction={async () => {
                if (!(await confirmClearFinished())) return;
                try {
                  clearFinishedBackgroundDownloads();
                } catch (error) {
                  await showFailureToast(error, {
                    title: "Could Not Clear Downloads",
                    primaryAction: copyErrorAction(errorText(error)),
                  });
                }
                refresh();
              }}
            />
          )}
        </ActionPanel.Section>
        {(removesLast || canCancelAll) && (
          <ActionPanel.Section>
            {removesLast && removeOrCancel}
            {canCancelAll && (
              <Action
                title="Cancel All Downloads"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                onAction={cancelAll}
              />
            )}
          </ActionPanel.Section>
        )}
      </ActionPanel>
    );
  };

  const row = (status: Download) => {
    const { title, url, playlist } = downloadMeta(status);
    const format = formatTag(status);
    const isCanceling = canceling.has(status.id);
    const subtitles = rowSubtitles(status);
    const label = stateLabel(status, isCanceling);
    const detailText = accessoryText(status);
    const percent = isTerminal(status.state) ? undefined : progressPercent(status);
    // The sidebar leaves a row half its width, and shows all of this itself.
    const accessories = showDetail
      ? percent === undefined
        ? []
        : [{ text: `${percent}%` }]
      : [
          ...(playlist ? [{ text: playlistAccessory(playlist.title), tooltip: playlist.title }] : []),
          ...subtitleAccessories(subtitles?.codes ?? []),
          ...(format ? [{ tag: { value: format, color: Color.SecondaryText } }] : []),
          // The checkmark says it, and the language tags need the room.
          ...(label === "Completed" ? [] : [{ text: label }]),
          ...(detailText ? [{ text: detailText }] : []),
        ];
    return (
      <List.Item
        key={status.id}
        id={status.id}
        icon={{ value: listIcon(status, isCanceling), tooltip: label }}
        title={title}
        subtitle={showDetail ? undefined : { value: siteName(url), tooltip: url }}
        keywords={rowKeywords(status)}
        accessories={accessories}
        detail={
          <DownloadDetail
            status={status}
            stateLabel={label}
            progress={!isTerminal(status.state) && status.state !== "starting"}
            subtitles={subtitles}
            probe={showDetail && selectedId === status.id}
          />
        }
        actions={actions(status, url, title)}
      />
    );
  };

  return (
    <List
      isLoading={isLoading}
      navigationTitle={batchFilter && rows.length > 0 ? batchTitle(rows) : undefined}
      isShowingDetail={rows.length > 0 && showDetail}
      onSelectionChange={setSelectedId}
      searchBarPlaceholder="Search by title or URL..."
      searchBarAccessory={
        openedBatch ? (
          // The batch is listed first: Raycast selects the first item on mount.
          <List.Dropdown
            tooltip="Show"
            value={batchFilter ?? ALL_DOWNLOADS}
            onChange={(value) => setBatchFilter(value === ALL_DOWNLOADS ? undefined : value)}
          >
            <List.Dropdown.Item title={openedBatchName} value={openedBatch} />
            <List.Dropdown.Item title="All Downloads" value={ALL_DOWNLOADS} />
          </List.Dropdown>
        ) : undefined
      }
    >
      {rows.length === 0 && !isLoading ? (
        <List.EmptyView
          title={batchFilter ? "No Downloads in This Batch" : "No Downloads"}
          description={
            batchFilter
              ? "Its downloads were removed from Download History."
              : "Downloads you start in Download Video or Download Batch appear here."
          }
          actions={
            <ActionPanel>
              {showAllAction}
              <Action
                title="New Download"
                icon={Icon.Download}
                shortcut={Keyboard.Shortcut.Common.New}
                onAction={newDownload}
              />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {active.length > 0 && <List.Section title="Active">{active.map(row)}</List.Section>}
          {finished.length > 0 && <List.Section title="Finished">{finished.map(row)}</List.Section>}
        </>
      )}
    </List>
  );
}
