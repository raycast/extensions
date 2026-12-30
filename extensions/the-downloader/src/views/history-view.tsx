import { useEffect, useRef, useState } from "react";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Color,
  Icon,
  Image,
  Keyboard,
  LaunchType,
  List,
  Toast,
  confirmAlert,
  launchCommand,
  open,
  showHUD,
  showInFinder,
  showToast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { CARD_W, historyCardSvg } from "../lib/charts.js";
import { errorText, escapeMarkdown, formatBytes, formatClock, plural } from "../lib/format.js";
import {
  HistoryEntry,
  HistoryFilter,
  clearHistory,
  groupByDay,
  historyCsv,
  loadHistory,
  matchesFilter,
  matchesSearch,
  removeFromHistory,
  removeManyFromHistory,
  totalBytes,
} from "../lib/history.js";
import { KIND_COLOR, KIND_ICON, canChat, hostOf, itemNoun, kindTitle, safeImageUrl } from "../lib/kinds.js";
import { siteName } from "../lib/media-info.js";
import { markdownImage } from "../lib/svg.js";
import { uniqueFilePath } from "../lib/unique-path.js";
import { downloadPath } from "../utils.js";
import { settleOnStart } from "../lib/jobs/env.js";
import { canPause } from "../lib/jobs/client.js";
import { JobLists, ListedJob, stopTitleFor } from "../lib/jobs/queue-view.js";
import { runningRow, stopRunningJob, useJobLists } from "../lib/jobs/use-running-jobs.js";
import { ChatAboutLinkAction } from "./chat-action.js";
import { JobView } from "./job-view.js";
import { AllDownloadsActions, PauseDownloadAction, ResumeDownloadAction, StartNowAction } from "./queue-actions.js";
import { RecordingStopActions } from "./recording-actions.js";

const FILTERS: { value: HistoryFilter; title: string; icon: Icon }[] = [
  { value: "all", title: "All Downloads", icon: Icon.Download },
  { value: "video", title: "Videos", icon: Icon.Video },
  { value: "audio", title: "Audio", icon: Icon.Music },
  { value: "images", title: "Images & Galleries", icon: Icon.Image },
  { value: "website", title: "Webpages", icon: Icon.Globe },
  { value: "transcript", title: "Transcripts", icon: Icon.Document },
  { value: "file", title: "Files", icon: Icon.Box },
  { value: "failed", title: "Failed", icon: Icon.XMarkCircle },
];

/** The filter a dropdown value names; "all" for one this version no longer has (a stored "spotify"). */
function asFilter(value: string): HistoryFilter {
  return FILTERS.find((f) => f.value === value)?.value ?? "all";
}

/** Opens the history from the Download form and the live view. */
export const HISTORY_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "h" },
  Windows: { modifiers: ["ctrl", "shift"], key: "h" },
};

const toggleDetailsShortcut: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "d" },
  Windows: { modifiers: ["ctrl", "shift"], key: "d" },
};

function tildify(p: string): string {
  const home = os.homedir();
  return p.startsWith(home) ? `~${p.slice(home.length)}` : p;
}

function titleOf(e: HistoryEntry): string {
  if (e.title) return e.title;
  if (e.filePath) return path.basename(e.filePath, path.extname(e.filePath));
  return hostOf(e.url);
}

function sizeText(e: HistoryEntry): string | undefined {
  if (e.items) return plural(e.items, itemNoun(e.kind));
  return e.bytes !== undefined ? formatBytes(e.bytes) : undefined;
}

function iconOf(e: HistoryEntry): Image.ImageLike {
  if (e.status === "failed") return { source: Icon.XMarkCircle, tintColor: Color.Red };
  const thumbnail = safeImageUrl(e.thumbnail);
  return thumbnail
    ? { source: thumbnail, mask: Image.Mask.RoundedRectangle, fallback: KIND_ICON[e.kind] }
    : { source: KIND_ICON[e.kind], tintColor: KIND_COLOR[e.kind] };
}

function badgeOf(e: HistoryEntry): { badge: string; caption?: string } {
  if (e.items) return { badge: String(e.items), caption: `${itemNoun(e.kind)}s` };
  const ext = e.filePath ? path.extname(e.filePath).slice(1).toUpperCase() : "";
  return { badge: ext || kindTitle(e.kind).toUpperCase().slice(0, 5) };
}

function whenText(e: HistoryEntry): string {
  return new Date(e.finishedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function detailMarkdown(e: HistoryEntry): string {
  // A run of backticks inside the tool's error would close the code fence early.
  const error =
    e.status === "failed" && e.error ? `\n\n\`\`\`\n${e.error.slice(0, 1200).replace(/`{3,}/g, "` ` `")}\n\`\`\`` : "";
  const thumbnail = safeImageUrl(e.thumbnail);
  if (thumbnail) {
    return `![${titleOf(e).replace(/[[\]]/g, "")}](${thumbnail})\n\n### ${escapeMarkdown(titleOf(e))}${error}`;
  }
  const { badge, caption } = badgeOf(e);
  const lines = [
    [kindTitle(e.kind), sizeText(e)].filter(Boolean).join(" · "),
    e.status === "failed" ? "Failed" : `Saved ${whenText(e)}`,
  ];
  const card = historyCardSvg({
    kind: e.kind,
    status: e.status,
    title: titleOf(e),
    badge,
    badgeCaption: caption,
    lines,
  });
  return `${markdownImage(card, `card-${e.id}`, CARD_W)}${error}`;
}

/** Write the listed downloads to a file in the download folder. */
async function exportHistory(entries: HistoryEntry[], format: "csv" | "json") {
  try {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    fs.mkdirSync(downloadPath, { recursive: true });
    const target = uniqueFilePath(downloadPath, `The Downloader History ${day}`, format);
    fs.writeFileSync(target, format === "csv" ? historyCsv(entries) : `${JSON.stringify(entries, null, 2)}\n`, "utf-8");
    await showToast({
      style: Toast.Style.Success,
      title: "History Exported",
      message: `${plural(entries.length, "download")} · ${path.basename(target)}`,
      primaryAction: {
        title: process.platform === "win32" ? "Show in Explorer" : "Show in Finder",
        onAction: () => showInFinder(target),
      },
      secondaryAction: { title: "Open", onAction: () => open(target) },
    });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't export the History" });
  }
}

/** Open the Download command, with a link to download again or empty for a new one. */
async function openDownload(url?: string) {
  try {
    await launchCommand({ name: "index", type: LaunchType.UserInitiated, context: url ? { url } : undefined });
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open the Download command",
      message: error instanceof Error ? error.message : undefined,
    });
  }
}

/**
 * A download that runs, waits or is paused (never a recording): Show Download stays on Enter, then what its state
 * allows (Resume Download, Start Now, Pause Download), its stop (Remove from Queue for a waiting one), and Pause All
 * and Resume All for every download listed.
 */
function UnfinishedActions({ listed, lists }: { listed: ListedJob; lists: JobLists }) {
  const { job, liveness } = listed;
  return (
    <ActionPanel>
      <Action.Push title="Show Download" icon={Icon.Eye} target={<JobView dir={job.dir} />} />
      {liveness === "paused" && <ResumeDownloadAction dir={job.dir} />}
      {liveness === "queued" && <StartNowAction dir={job.dir} />}
      {canPause(job, liveness) && <PauseDownloadAction dir={job.dir} />}
      <Action
        title={stopTitleFor(liveness)}
        icon={liveness === "queued" ? Icon.XMarkCircle : Icon.Stop}
        // A paused download's stop removes the partial files its pause kept.
        style={liveness === "paused" ? Action.Style.Destructive : Action.Style.Regular}
        shortcut={Keyboard.Shortcut.Common.Remove}
        onAction={() => void stopRunningJob(job.dir)}
      />
      <ActionPanel.Section>
        <AllDownloadsActions lists={lists} />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

/**
 * Everything downloaded with The Downloader, newest first and grouped by day.
 * Also opened from the Download form and the live download view.
 */
export function DownloadHistory() {
  const [entries, setEntries] = useState<HistoryEntry[]>();
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [showingDetail, setShowingDetail] = useState(true);
  const [searchText, setSearchText] = useState("");
  // Whether each entry's file is still there. Files can be moved or deleted
  // after the download, so this is re-checked on every read, not only when the list changes.
  const [exists, setExists] = useState<Map<string, boolean | undefined>>(() => new Map());
  // Why the last read failed, shown instead of an empty list until a read succeeds.
  const [loadError, setLoadError] = useState<string>();
  // The read below, for the Try Again action.
  const reload = useRef<() => Promise<void>>(async () => undefined);

  // Bumped by every local change (Remove, Clear): a read that started before
  // it is older than what's on screen and must not be shown.
  const localChanges = useRef(0);

  // Downloads can finish while History is open (in the form behind it, Fast
  // Download or the AI tool), so re-read it every couple of seconds and
  // re-render only when something changed. One read at a time, so an older
  // read can never finish after a newer one.
  useEffect(() => {
    let active = true;
    let reading = false;
    let last = "";
    const load = async () => {
      if (reading) return;
      reading = true;
      const changesAtStart = localChanges.current;
      try {
        const list = await loadHistory();
        // Checked off the main thread, all at once: a long history, or files on a
        // slow network drive, must not freeze the list every couple of seconds.
        const presence = new Map(
          await Promise.all(
            list.map(async (e): Promise<[string, boolean | undefined]> => [
              e.id,
              e.filePath || (e.status === "done" && e.folder)
                ? await fs.promises.access(e.filePath || e.folder).then(
                    () => true,
                    (error: NodeJS.ErrnoException) =>
                      error.code === "ENOENT" || error.code === "ENOTDIR" ? false : undefined,
                  )
                : undefined,
            ]),
          ),
        );
        if (active) setLoadError(undefined);
        const serialized = JSON.stringify(list) + JSON.stringify([...presence]);
        if (active && changesAtStart === localChanges.current && serialized !== last) {
          last = serialized;
          setEntries(list);
          setExists(presence);
        }
      } catch (error) {
        // An unreadable store must not leave the list loading forever, nor look
        // empty: the error is shown until a read (the next tick, or Try Again) works.
        console.error("Could not load the download history", error);
        if (active) {
          setLoadError(errorText(error));
          setEntries((current) => current ?? []);
        }
      } finally {
        reading = false;
      }
    };
    reload.current = load;
    void load();
    // Downloads that finished while Raycast was closed go into the history first; read it again once they have.
    // Download History shows what ended: a batch it sees over gets no notification on top (see `settleFinishedJobs`).
    void settleOnStart({ viewing: true }).then(() => {
      if (active) void load();
    });
    const timer = setInterval(load, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  // Background downloads running, waiting in the queue and paused, above the finished ones. One that ends is settled
  // into the history, which is read again to show it there.
  const lists = useJobLists(() => void reload.current());
  const shown = (jobs: ListedJob[]) =>
    jobs.filter(
      ({ job, snapshot }) =>
        // Its kind decides, as for an entry; an unfinished download has not failed, so the Failed filter shows none.
        matchesFilter({ kind: job.spec.init.kind, status: "done" }, filter) &&
        matchesSearch(searchText, [snapshot.title ?? hostOf(job.spec.init.url), job.spec.init.url]),
    );
  const runningRows = shown(lists.running);
  const queuedRows = shown(lists.queued);
  const pausedRows = shown(lists.paused);

  // The filter's entries, narrowed by the words typed in the search. The list is
  // searched here rather than by Raycast, so an export holds exactly the rows shown.
  const visible = (entries ?? []).filter(
    (e) =>
      matchesFilter(e, filter) &&
      matchesSearch(searchText, [titleOf(e), e.uploader, e.source, hostOf(e.url), e.format, kindTitle(e.kind)]),
  );
  const groups = groupByDay(visible);
  // The detail pane shows type, size and date, and the narrow list beside it would cut them off.
  const split = showingDetail && visible.length > 0;

  async function remove(entry: HistoryEntry) {
    localChanges.current++;
    try {
      setEntries(await removeFromHistory(entry.id));
      await showToast({ style: Toast.Style.Success, title: "Removed from History" });
    } catch (error) {
      await showToast({ style: Toast.Style.Failure, title: "Couldn't remove from History", message: errorText(error) });
    }
  }

  // Entries of the list shown whose file was moved or deleted since the download.
  const missing = visible.filter((e) => exists.get(e.id) === false);

  async function removeMissing() {
    const confirmed = await confirmAlert({
      title: `Remove ${plural(missing.length, "Missing Download")}?`,
      message: "Their files were moved or deleted. Only the list changes.",
      icon: Icon.Trash,
      primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    localChanges.current++;
    try {
      setEntries(await removeManyFromHistory(missing.map((e) => e.id)));
      await showToast({ style: Toast.Style.Success, title: "Removed from History" });
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't remove from History" });
    }
  }

  async function clearAll() {
    const confirmed = await confirmAlert({
      title: "Clear Download History?",
      message: "Downloaded files stay where they are; only the list is cleared.",
      icon: Icon.Trash,
      primaryAction: { title: "Clear History", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    localChanges.current++;
    try {
      setEntries(await clearHistory());
    } catch (error) {
      await showToast({ style: Toast.Style.Failure, title: "Couldn't clear the History", message: errorText(error) });
    }
  }

  const newDownload = (
    <Action
      title="New Download"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      onAction={() => openDownload()}
    />
  );

  return (
    <List
      isLoading={entries === undefined}
      isShowingDetail={split}
      filtering={false}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search downloads by title, channel or site"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter" storeValue onChange={(value) => setFilter(asFilter(value))}>
          {FILTERS.map((f) => (
            <List.Dropdown.Item key={f.value} value={f.value} title={f.title} icon={f.icon} />
          ))}
        </List.Dropdown>
      }
    >
      {entries?.length === 0 && loadError && (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Couldn't read the download history"
          description={loadError}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={() => void reload.current()} />
              {newDownload}
            </ActionPanel>
          }
        />
      )}
      {entries?.length === 0 && !loadError && (
        <List.EmptyView
          icon={Icon.Download}
          title="No downloads yet"
          description="Everything you download with The Downloader shows up here."
          actions={<ActionPanel>{newDownload}</ActionPanel>}
        />
      )}
      {entries && entries.length > 0 && (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No matching downloads"
          description="Try another search or filter."
          actions={<ActionPanel>{newDownload}</ActionPanel>}
        />
      )}
      {runningRows.length > 0 && (
        <List.Section title="Downloading">
          {runningRows.map((listed) => {
            const { job, snapshot } = listed;
            // A recording is listed beside the downloads, each row with its own actions; it is never paused.
            const row = runningRow(snapshot, hostOf(job.spec.init.url));
            return snapshot.live ? (
              <List.Item
                key={job.spec.runId}
                title={row.title}
                icon={
                  snapshot.live.phase === "waiting"
                    ? { source: Icon.Clock, tintColor: Color.Orange }
                    : snapshot.live.phase === "finishing"
                      ? { source: Icon.CircleProgress, tintColor: Color.Blue }
                      : { source: Icon.CircleFilled, tintColor: Color.Red }
                }
                accessories={row.accessory ? [{ text: row.accessory }] : []}
                actions={
                  <ActionPanel>
                    {/* Showing it stays on Enter, as for a download: a stop is never one stray key away in a list. */}
                    <Action.Push title="Show Recording" icon={Icon.Eye} target={<JobView dir={job.dir} />} />
                    <RecordingStopActions
                      phase={snapshot.live.phase}
                      onStop={(mode) => void stopRunningJob(job.dir, mode)}
                    />
                  </ActionPanel>
                }
              />
            ) : (
              <List.Item
                key={job.spec.runId}
                title={row.title}
                subtitle={row.subtitle}
                icon={{ source: Icon.CircleProgress, tintColor: Color.Blue }}
                accessories={row.accessory ? [{ text: row.accessory }] : []}
                actions={<UnfinishedActions listed={listed} lists={lists} />}
              />
            );
          })}
        </List.Section>
      )}
      {queuedRows.length > 0 && (
        <List.Section title="Queued">
          {queuedRows.map((listed) => {
            const row = runningRow(listed.snapshot, hostOf(listed.job.spec.init.url));
            return (
              <List.Item
                key={listed.job.spec.runId}
                title={row.title}
                subtitle={row.subtitle}
                icon={{ source: Icon.Clock, tintColor: Color.SecondaryText }}
                actions={<UnfinishedActions listed={listed} lists={lists} />}
              />
            );
          })}
        </List.Section>
      )}
      {pausedRows.length > 0 && (
        <List.Section title="Paused">
          {pausedRows.map((listed) => {
            const row = runningRow(listed.snapshot, hostOf(listed.job.spec.init.url));
            // Nobody paused it (a site's block, a lost connection): it wants a look.
            const blocked = listed.snapshot.queue?.state === "paused" && listed.snapshot.queue.reason !== undefined;
            return (
              <List.Item
                key={listed.job.spec.runId}
                title={row.title}
                subtitle={row.subtitle}
                icon={{ source: Icon.Pause, tintColor: blocked ? Color.Orange : Color.SecondaryText }}
                actions={<UnfinishedActions listed={listed} lists={lists} />}
              />
            );
          })}
        </List.Section>
      )}
      {groups.map((group) => (
        <List.Section
          key={group.title}
          title={group.title}
          subtitle={[plural(group.entries.length, "download"), formatBytes(totalBytes(group.entries)).replace("—", "")]
            .filter(Boolean)
            .join(" · ")}
        >
          {group.entries.map((e) => {
            const fileExists = exists.get(e.id);
            const filePath = e.filePath && fileExists ? e.filePath : undefined;
            const size = sizeText(e);
            const took = e.finishedAt > e.startedAt ? formatClock((e.finishedAt - e.startedAt) / 1000) : undefined;
            return (
              <List.Item
                key={e.id}
                title={titleOf(e)}
                icon={iconOf(e)}
                accessories={[
                  ...(e.status === "failed" ? [{ tag: { value: "Failed", color: Color.Red } }] : []),
                  ...(fileExists === false ? [{ tag: { value: "Missing", color: Color.Orange } }] : []),
                  ...(split
                    ? []
                    : [
                        ...(size ? [{ text: size }] : []),
                        { tag: { value: kindTitle(e.kind), color: KIND_COLOR[e.kind] } },
                        { date: new Date(e.finishedAt), tooltip: whenText(e) },
                      ]),
                ]}
                detail={
                  <List.Item.Detail
                    markdown={detailMarkdown(e)}
                    metadata={
                      <List.Item.Detail.Metadata>
                        <List.Item.Detail.Metadata.Label
                          title="Status"
                          text={
                            e.status === "failed"
                              ? "Failed"
                              : fileExists === false
                                ? "File or folder missing — download again"
                                : "Saved"
                          }
                          icon={
                            e.status === "failed"
                              ? { source: Icon.XMarkCircle, tintColor: Color.Red }
                              : fileExists === false
                                ? { source: Icon.QuestionMarkCircle, tintColor: Color.Orange }
                                : { source: Icon.CheckCircle, tintColor: Color.Green }
                          }
                        />
                        <List.Item.Detail.Metadata.TagList title="Type">
                          <List.Item.Detail.Metadata.TagList.Item
                            text={kindTitle(e.kind)}
                            color={KIND_COLOR[e.kind]}
                            icon={KIND_ICON[e.kind]}
                          />
                        </List.Item.Detail.Metadata.TagList>
                        {e.uploader && <List.Item.Detail.Metadata.Label title="Channel" text={e.uploader} />}
                        {e.duration ? (
                          <List.Item.Detail.Metadata.Label title="Duration" text={formatClock(e.duration)} />
                        ) : null}
                        <List.Item.Detail.Metadata.Label title="Source" text={siteName(e.source) ?? hostOf(e.url)} />
                        {e.format && <List.Item.Detail.Metadata.Label title="Format" text={e.format} />}
                        {size && <List.Item.Detail.Metadata.Label title={e.items ? "Saved" : "Size"} text={size} />}
                        {took && <List.Item.Detail.Metadata.Label title="Took" text={took} />}
                        <List.Item.Detail.Metadata.Label title="Finished" text={whenText(e)} />
                        <List.Item.Detail.Metadata.Separator />
                        <List.Item.Detail.Metadata.Label title="Folder" text={tildify(e.folder)} icon={Icon.Folder} />
                        {e.filePath && (
                          <List.Item.Detail.Metadata.Label
                            title="File"
                            text={path.basename(e.filePath)}
                            icon={fileExists ? Icon.Document : Icon.QuestionMarkCircle}
                          />
                        )}
                        <List.Item.Detail.Metadata.Link title="Original" text={hostOf(e.url)} target={e.url} />
                      </List.Item.Detail.Metadata>
                    }
                  />
                }
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      {filePath ? (
                        <>
                          <Action title="Open File" icon={Icon.Play} onAction={() => open(filePath)} />
                          <Action.ShowInFinder path={filePath} />
                        </>
                      ) : e.status === "done" && !e.filePath && fileExists ? (
                        <Action title="Open Folder" icon={Icon.Folder} onAction={() => open(e.folder)} />
                      ) : null}
                      <Action
                        title="Download Again"
                        icon={Icon.Download}
                        shortcut={{
                          macOS: { modifiers: ["cmd", "shift"], key: "r" },
                          Windows: { modifiers: ["ctrl", "shift"], key: "r" },
                        }}
                        onAction={() => openDownload(e.url)}
                      />
                      {canChat(e.url) && <ChatAboutLinkAction url={e.url} />}
                      <Action
                        title={showingDetail ? "Hide Details" : "Show Details"}
                        icon={showingDetail ? Icon.EyeDisabled : Icon.Eye}
                        shortcut={toggleDetailsShortcut}
                        onAction={() => setShowingDetail((v) => !v)}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      {filePath && (
                        <>
                          <Action
                            title="Copy File"
                            icon={Icon.CopyClipboard}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                            onAction={async () => {
                              await Clipboard.copy({ file: filePath });
                              await showHUD("Copied to Clipboard");
                            }}
                          />
                          <Action.CopyToClipboard
                            title="Copy Path"
                            content={filePath}
                            shortcut={Keyboard.Shortcut.Common.CopyPath}
                          />
                        </>
                      )}
                      <Action.CopyToClipboard title="Copy Original URL" content={e.url} />
                      {e.error && <Action.CopyToClipboard title="Copy Error" content={e.error} />}
                      <Action.OpenInBrowser
                        title="Open Original"
                        url={e.url}
                        shortcut={Keyboard.Shortcut.Common.Open}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      {newDownload}
                      <Action
                        title="Remove from History"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={() => remove(e)}
                      />
                      {missing.length > 0 && (
                        <Action
                          title="Remove Missing Downloads…"
                          icon={Icon.Trash}
                          style={Action.Style.Destructive}
                          onAction={removeMissing}
                        />
                      )}
                      <Action
                        title="Clear History…"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.RemoveAll}
                        onAction={clearAll}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      <Action
                        title="Export List as CSV"
                        icon={Icon.Download}
                        onAction={() => exportHistory(visible, "csv")}
                      />
                      <Action
                        title="Export List as JSON"
                        icon={Icon.Download}
                        onAction={() => exportHistory(visible, "json")}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ))}
    </List>
  );
}
