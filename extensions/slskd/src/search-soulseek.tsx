import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  LaunchType,
  List,
  Toast,
  confirmAlert,
  launchCommand,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  deleteSearch,
  enqueueDownloads,
  getDirectoryContents,
  getSearch,
  getSearchResponses,
  listSearches,
  showError,
  startSearch,
  stopSearch,
} from "./api/client";
import type { Search, SearchFile, SearchResponse } from "./api/types";
import { ErrorView } from "./components/error-view";
import { basename, dirname, formatBytes, formatSpeed } from "./lib/format";

const POLL_INTERVAL_MS = 1000;
const MAX_SECTIONS = 150;
const LOSSLESS = new Set(["flac", "wav", "alac", "ape", "aif", "aiff", "wv", "dsf", "dff"]);
const AUDIO = new Set([...LOSSLESS, "mp3", "m4a", "aac", "ogg", "opus", "wma"]);

export default function Command() {
  const [searchText, setSearchText] = useState("");
  const { push } = useNavigation();
  const { data, isLoading, error, revalidate } = useCachedPromise(listSearches, [], {
    onError: (error) => showError(error, "Couldn't load searches"),
  });

  const query = searchText.trim();
  const recent = useMemo(() => {
    const needle = query.toLowerCase();
    return (Array.isArray(data) ? data : [])
      .filter((search) => search.searchText.toLowerCase().includes(needle))
      .sort((a, b) => new Date(b.startedAt ?? 0).getTime() - new Date(a.startedAt ?? 0).getTime());
  }, [data, query]);

  const remove = async (search: Search) => {
    const confirmed = await confirmAlert({
      title: "Delete Search?",
      message: `Removes “${search.searchText}” and its results from slskd.`,
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await deleteSearch(search.id);
      await showToast({ style: Toast.Style.Success, title: "Search deleted" });
      revalidate();
    } catch (error) {
      await showError(error, "Couldn't delete search");
    }
  };

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search Soulseek for artists, albums, or files"
    >
      {query ? (
        <List.Section title="New Search">
          <List.Item
            title={`Search for “${query}”`}
            icon={Icon.MagnifyingGlass}
            actions={
              <ActionPanel>
                <Action
                  title="Search Soulseek"
                  icon={Icon.MagnifyingGlass}
                  onAction={() => push(<SearchResults query={query} onDone={revalidate} />)}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : error && !data ? (
        <ErrorView title="Couldn't Load Searches" error={error} onRetry={revalidate} />
      ) : (
        !isLoading &&
        recent.length === 0 && (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title="Type to Search Soulseek"
            description="Press Return to start the search."
          />
        )
      )}
      <List.Section title="Recent Searches">
        {recent.map((search) => (
          <List.Item
            key={search.id}
            title={search.searchText}
            icon={search.isComplete ? Icon.MagnifyingGlass : Icon.Hourglass}
            accessories={[
              { text: `${search.responseCount} responses`, tooltip: "Users who responded" },
              { text: `${search.fileCount} files`, tooltip: "Files found" },
              ...(search.startedAt ? [{ date: new Date(search.startedAt), tooltip: "Started" }] : []),
            ]}
            actions={
              <ActionPanel>
                <Action
                  title="Show Results"
                  icon={Icon.List}
                  onAction={() =>
                    push(<SearchResults query={search.searchText} searchId={search.id} onDone={revalidate} />)
                  }
                />
                <Action
                  title="Search Again"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={() => push(<SearchResults query={search.searchText} onDone={revalidate} />)}
                />
                <Action
                  title="Delete Search"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={{ modifiers: ["ctrl"], key: "x" }}
                  onAction={() => remove(search)}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

type ResultFilter = "all" | "free" | "lossless";

interface FolderGroup {
  key: string;
  response: SearchResponse;
  directory: string;
  files: SearchFile[];
}

function SearchResults(props: { query: string; searchId?: string; onDone: () => void }) {
  const { query, onDone } = props;
  const [id] = useState(() => props.searchId ?? randomUUID());
  const [filter, setFilter] = useState<ResultFilter>("all");
  // Whether slskd knows this search; a retry after a failed start starts it again.
  const started = useRef(Boolean(props.searchId));

  const {
    data: status,
    error: statusError,
    revalidate: refreshStatus,
  } = usePromise(
    async (searchId: string) => {
      if (!started.current) {
        await startSearch(searchId, query);
        started.current = true;
        onDone();
      }
      return getSearch(searchId);
    },
    [id],
    { onError: (error) => showError(error, "Search failed") },
  );

  // slskd only exposes responses once a search has completed.
  const {
    data: responses,
    error: responsesError,
    revalidate: refreshResponses,
  } = usePromise(getSearchResponses, [id], {
    execute: status?.isComplete === true,
    onData: () => onDone(),
    onError: (error) => showError(error, "Couldn't load results"),
  });

  // Poll the search state until it completes; stop on errors and when the view closes.
  useEffect(() => {
    if (!status || status.isComplete || statusError) return;
    const timer = setTimeout(refreshStatus, POLL_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [status, statusError, refreshStatus]);

  const error = statusError ?? responsesError;
  const retry = statusError ? refreshStatus : refreshResponses;

  const groups = useMemo(() => groupResults(responses ?? [], filter), [responses, filter]);
  const visibleGroups = groups.slice(0, MAX_SECTIONS);
  const searching = !responses && !error;

  const stop = async () => {
    try {
      await stopSearch(id);
      await showToast({ style: Toast.Style.Success, title: "Search stopped", message: "Loading results…" });
    } catch (error) {
      await showError(error, "Couldn't stop search");
    }
  };

  const download = async (response: SearchResponse, files: SearchFile[], what: string) => {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Queueing ${what}` });
    try {
      const outcome = await enqueueDownloads(response.username, files, id);
      if (outcome.queued === 0) {
        toast.style = Toast.Style.Failure;
        toast.title = "Couldn't queue download";
        toast.message = outcome.failures[0]?.message;
        return;
      }
      toast.style = outcome.failures.length > 0 ? Toast.Style.Failure : Toast.Style.Success;
      toast.title =
        outcome.failures.length > 0
          ? `Queued ${outcome.queued} of ${files.length} files`
          : `Queued ${outcome.queued} ${outcome.queued === 1 ? "file" : "files"}`;
      toast.message = outcome.failures[0]?.message;
      toast.primaryAction = {
        title: "Show Transfers",
        onAction: () => openTransfers(),
      };
    } catch (error) {
      toast.hide();
      await showError(error, "Couldn't queue download");
    }
  };

  const downloadFolder = async (group: FolderGroup) => {
    const folder = basename(group.directory) || group.directory;
    const toast = await showToast({ style: Toast.Style.Animated, title: `Loading contents of ${folder}` });
    let files: SearchFile[];
    try {
      // The section only lists the files that matched the search and filter; queue the whole folder.
      files = (await getDirectoryContents(group.response.username, group.directory)).files;
    } catch (error) {
      toast.hide();
      await showError(error, "Couldn't load folder");
      return;
    }
    if (files.length === 0) {
      toast.style = Toast.Style.Failure;
      toast.title = `${folder} is empty`;
      return;
    }
    toast.hide();
    await download(group.response, files, `${files.length} ${files.length === 1 ? "file" : "files"} from ${folder}`);
  };

  const emptyTitle = searching
    ? `Searching… ${status?.responseCount ?? 0} responses · ${status?.fileCount ?? 0} files`
    : "No Results";

  return (
    <List
      navigationTitle={query}
      isLoading={searching}
      searchBarPlaceholder="Filter results by file, folder, or user"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter" value={filter} onChange={(value) => setFilter(value as ResultFilter)}>
          <List.Dropdown.Item title="All Results" value="all" icon={Icon.List} />
          <List.Dropdown.Item title="Free Upload Slot" value="free" icon={Icon.CheckCircle} />
          <List.Dropdown.Item title="Lossless Only" value="lossless" icon={Icon.Music} />
        </List.Dropdown>
      }
    >
      {error ? (
        <ErrorView title="Search Failed" error={error} onRetry={retry} />
      ) : (
        <List.EmptyView
          icon={searching ? Icon.MagnifyingGlass : Icon.XMarkCircle}
          title={emptyTitle}
          description={
            searching ? "slskd shows results once the search completes." : "Try a different search or filter."
          }
          actions={
            searching ? (
              <ActionPanel>
                <Action title="Stop Search" icon={Icon.Stop} onAction={stop} />
              </ActionPanel>
            ) : undefined
          }
        />
      )}
      {visibleGroups.map((group) => (
        <List.Section key={group.key} title={sectionTitle(group)} subtitle={sectionSubtitle(group)}>
          {group.files.map((file) => (
            <List.Item
              key={file.filename}
              title={basename(file.filename)}
              icon={AUDIO.has(extensionOf(file)) ? Icon.Music : Icon.Document}
              keywords={[group.response.username, basename(group.directory)]}
              accessories={fileAccessories(file)}
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    <Action
                      title="Download File"
                      icon={Icon.Download}
                      onAction={() => download(group.response, [file], basename(file.filename))}
                    />
                    {/* Read-only second, so the secondary action (⌘↵) never queues a whole folder. */}
                    <Action title="Show Transfers" icon={Icon.ArrowDownCircle} onAction={openTransfers} />
                    <Action
                      title="Download Folder"
                      icon={Icon.Folder}
                      shortcut={{ modifiers: ["cmd"], key: "d" }}
                      onAction={() => downloadFolder(group)}
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <Action.CopyToClipboard
                      title="Copy File Path"
                      content={file.filename}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                    <Action.CopyToClipboard
                      title="Copy Username"
                      content={group.response.username}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
                    />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

async function openTransfers() {
  try {
    await launchCommand({ name: "show-transfers", type: LaunchType.UserInitiated, context: { kind: "downloads" } });
  } catch (error) {
    await showError(error, "Couldn't open transfers");
  }
}

function extensionOf(file: SearchFile): string {
  const fromName = basename(file.filename).split(".").pop() ?? "";
  return (file.extension || fromName).replace(/^\./, "").toLowerCase();
}

/** Groups files by user and folder; peers with free slots, then faster peers, then shorter queues first. */
function groupResults(responses: SearchResponse[], filter: ResultFilter): FolderGroup[] {
  const sorted = [...responses]
    .filter((response) => filter !== "free" || response.hasFreeUploadSlot)
    .sort(
      (a, b) =>
        Number(b.hasFreeUploadSlot) - Number(a.hasFreeUploadSlot) ||
        b.uploadSpeed - a.uploadSpeed ||
        a.queueLength - b.queueLength,
    );

  const groups: FolderGroup[] = [];
  for (const response of sorted) {
    const byFolder = new Map<string, SearchFile[]>();
    for (const file of response.files ?? []) {
      if (filter === "lossless" && !LOSSLESS.has(extensionOf(file))) continue;
      const directory = dirname(file.filename);
      byFolder.set(directory, [...(byFolder.get(directory) ?? []), file]);
    }
    for (const [directory, files] of byFolder) {
      files.sort((a, b) => a.filename.localeCompare(b.filename, "en-US", { numeric: true }));
      groups.push({ key: `${response.username}\u0000${directory}`, response, directory, files });
    }
  }
  return groups;
}

function sectionTitle(group: FolderGroup): string {
  const folder = basename(group.directory) || group.directory || "/";
  return `${group.response.username} — ${folder}`;
}

function sectionSubtitle(group: FolderGroup): string {
  const { response, files } = group;
  const availability = response.hasFreeUploadSlot ? "free slot" : `queue ${response.queueLength}`;
  const size = formatBytes(files.reduce((sum, file) => sum + file.size, 0));
  return `${files.length} ${files.length === 1 ? "file" : "files"} · ${size} · ${availability} · ${formatSpeed(response.uploadSpeed)}`;
}

function fileAccessories(file: SearchFile): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [];
  const extension = extensionOf(file).toUpperCase();
  let quality = "";
  if (file.bitDepth && file.sampleRate) quality = `${file.bitDepth}/${trimKhz(file.sampleRate)}`;
  else if (file.bitRate) quality = `${file.bitRate} kbps${file.isVariableBitRate ? " VBR" : ""}`;
  if (extension) {
    const lossless = LOSSLESS.has(extension.toLowerCase());
    accessories.push({
      tag: { value: quality ? `${extension} ${quality}` : extension, color: lossless ? Color.Green : undefined },
      tooltip: "Format",
    });
  }
  if (file.length) accessories.push({ text: formatLength(file.length), tooltip: "Length" });
  accessories.push({ text: formatBytes(file.size), tooltip: "Size" });
  return accessories;
}

function trimKhz(sampleRate: number): string {
  return `${Number((sampleRate / 1000).toFixed(1))} kHz`;
}

function formatLength(seconds: number): string {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
