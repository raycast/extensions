import { Action, ActionPanel, Color, Icon, Keyboard, List, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { dedupeEntries, readLink, type Entry, type ReadResult } from "../lib/batch-entries.js";
import { QUALITIES, QUALITY_TITLES, type Quality } from "../lib/batch-quality.js";
import { BATCH_LIMIT, startBatch, type BatchPick } from "../lib/batch-start.js";
import {
  alreadyRunningMessage,
  chooserTitle,
  downloadedKeys,
  downloadActionTitle,
  durationText,
  entryTitle,
  mediaNoun,
  selectActionTitle,
  initialTicks,
  readingTitle,
  readProblems,
  sectionSubtitle,
  selectableKeys,
  startedToast,
  tickedPicks,
  toSections,
  totalReadFailure,
  withoutSubmitted,
} from "../lib/choose-videos.js";
import { fillEntryDetails, needsDetails, readEntryDetails, withDetails } from "../lib/entry-details.js";
import { plural } from "../lib/history-labels.js";
import { SELECT_ALL_SHORTCUT, UPDATE_LIBRARIES_SHORTCUT } from "../lib/shortcuts.js";
import {
  copyToClipboardAction,
  describeYtdlpError,
  downloadPath,
  failToast,
  getffmpegPath,
  getytdlPath,
  isMac,
  type FriendlyError,
} from "../utils.js";
import Updater from "./updater.js";

// Raycast gives a list's second action this shortcut by itself.
const SECOND_ACTION_KEYS = isMac ? "⌘↵" : "Ctrl+Enter";

const copyErrorAction = (text: string) => copyToClipboardAction("Copy Error", text);

type Chooser = { results: ReadResult[]; downloaded: ReadonlySet<string>; ticked: ReadonlySet<string> };

function openChooser(results: ReadResult[]): Chooser {
  const downloaded = downloadedKeys(results, downloadPath);
  return { results, downloaded, ticked: initialTicks(results, downloaded) };
}

export function ChooseVideos(props: {
  results?: ReadResult[]; // already through dedupeEntries
  loading?: { links: string[] };
  quality?: Quality;
  // Opening another view hides the chooser's toasts, so that view shows this one.
  onStarted: (batchId: string, toast: { title: string; message?: string }) => void;
}) {
  const { push } = useNavigation();
  const [links] = useState(props.results ? [] : (props.loading?.links ?? []));
  const [chooser, setChooser] = useState(() => openChooser(props.results ?? []));
  // What was read, before any track's details arrive.
  const [opened, setOpened] = useState(props.results ?? []);
  const [failure, setFailure] = useState<{ title: string; message: string; problems: string; needsUpdate: boolean }>();
  const [quality, setQuality] = useState<Quality>(props.quality ?? "best");
  const [query, setQuery] = useState("");
  const isStartingRef = useRef(false);
  const readFailedRef = useRef(false);

  const { results, downloaded, ticked } = chooser;
  const sections = toSections(results);
  const selectable = selectableKeys(sections);
  const picks = tickedPicks(sections, ticked);
  const listed = mediaNoun(sections.flatMap(({ entries }) => entries));

  const setTicked = (ticked: ReadonlySet<string>) => setChooser((current) => ({ ...current, ticked }));
  const toggle = (key: string) =>
    setChooser((current) => {
      const ticked = new Set(current.ticked);
      if (!ticked.delete(key)) ticked.add(key);
      return { ...current, ticked };
    });

  // usePromise aborts a read when it starts another (Try Again) and when the chooser closes.
  const readAbort = useRef<AbortController>(null);
  const reading = usePromise(
    async (links: string[]) => {
      const signal = readAbort.current?.signal ?? new AbortController().signal;
      // Development mode mounts twice, and aborts the first read before this continues.
      await Promise.resolve();
      if (signal.aborted) return;
      const toast = await showToast({ style: Toast.Style.Animated, title: readingTitle(0, links.length) });
      const loaded: ReadResult[] = [];
      const failures: { link: string; error: FriendlyError }[] = [];
      for (const [index, link] of links.entries()) {
        try {
          signal.throwIfAborted();
          loaded.push(await readLink(link, getytdlPath(), signal));
        } catch (error) {
          if (!signal.aborted) failures.push({ link, error: describeYtdlpError(error) });
        }
        if (signal.aborted) {
          await toast.hide().catch(() => undefined);
          return;
        }
        toast.title = readingTitle(index + 1, links.length);
      }

      if (loaded.length > 0) {
        const deduped = dedupeEntries(loaded);
        setChooser(openChooser(deduped));
        setOpened(deduped);
      }
      if (failures.length === 0) {
        await toast.hide().catch(() => undefined);
        return;
      }
      const { title, message, problems } = readProblems(
        failures.map(({ link, error }) => ({ link, reason: error.message })),
      );
      if (loaded.length > 0) {
        failToast(toast, { title, message, primaryAction: copyErrorAction(problems) });
        return;
      }
      const { toastTitle, ...reason } = totalReadFailure(failures);
      readFailedRef.current = true;
      setFailure({ ...reason, problems });
      failToast(toast, { title: toastTitle, message: reason.message, primaryAction: copyErrorAction(problems) });
    },
    [links],
    // Every failure is shown above, so the hook shows none of its own.
    { execute: links.length > 0, abortable: readAbort, onError: () => undefined },
  );
  const isLoading = reading.isLoading;

  // Fills in untitled tracks once a playlist is read; aborted when the chooser closes.
  const detailsAbort = useRef<AbortController>(null);
  const filling = usePromise(
    async (opened: ReadResult[]) => {
      const signal = detailsAbort.current?.signal ?? new AbortController().signal;
      await fillEntryDetails(
        opened.flatMap(({ entries }) => entries).filter(needsDetails),
        (entry) => readEntryDetails(entry.url, getytdlPath(), signal),
        (key, details) =>
          setChooser((current) => ({ ...current, results: withDetails(current.results, key, details) })),
        signal,
      );
    },
    [opened],
    {
      execute: opened.some(({ entries }) => entries.some(needsDetails)),
      abortable: detailsAbort,
      // A track whose details can't be read keeps the name from its link.
      onError: () => undefined,
    },
  );
  const isFilling = filling.isLoading;

  const tryAgain = () => {
    readFailedRef.current = false;
    setFailure(undefined);
    void reading.revalidate();
  };

  // The updater can finish more than once, and a second read would reset the ticks.
  const onUpgrade = () => {
    if (readFailedRef.current) tryAgain();
  };

  const download = async (targets: BatchPick[]) => {
    if (isStartingRef.current) return;
    isStartingRef.current = true;
    const audio = mediaNoun(targets.map(({ entry }) => entry)) === "audio files";
    const count = plural(Math.min(targets.length, BATCH_LIMIT), "Download");
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: `Starting ${count}` });
      const { batchId, started, conflicts, total } = await startBatch(targets, quality, {
        downloadFolder: downloadPath,
        ytdlPath: getytdlPath(),
        ffmpegPath: getffmpegPath(),
      });
      // Downloading again then takes the next ones.
      setChooser((current) => ({ ...current, ticked: withoutSubmitted(current.ticked, targets) }));
      if (started.length === 0) {
        const message = alreadyRunningMessage(total, audio);
        await showFailureToast(message, { title: "Already Running", primaryAction: copyErrorAction(message) });
        return;
      }
      await toast.hide().catch(() => undefined);
      const counts = { started: started.length, conflicts: conflicts.length, total, audio };
      props.onStarted(batchId, startedToast(counts));
    } catch (error) {
      await showFailureToast(error, {
        title: `Could Not Start ${count}`,
        primaryAction: copyErrorAction(error instanceof Error ? error.message : String(error)),
      });
    } finally {
      isStartingRef.current = false;
    }
  };

  const downloadSelected = () => download(picks);
  const selectAllAction = (
    <Action
      title="Select All"
      icon={Icon.CheckList}
      shortcut={SELECT_ALL_SHORTCUT}
      onAction={() => setTicked(selectable)}
    />
  );
  // Every video that can be downloaded, ticked or not. When all are ticked,
  // Download Selected already reads Download All.
  const downloadAllAction = selectable.size > 0 && picks.length < selectable.size && (
    <Action title="Download All" icon={Icon.Download} onAction={() => download(tickedPicks(sections, selectable))} />
  );
  const downloadOrSelectAll =
    picks.length > 0 ? (
      <Action
        title={downloadActionTitle(picks.length, selectable.size)}
        icon={Icon.Download}
        onAction={downloadSelected}
      />
    ) : (
      selectable.size > 0 && selectAllAction
    );

  const row = (entry: Entry) => {
    const { key, duration, unavailable, uploader } = entry;
    const isTicked = ticked.has(key);
    const tag = unavailable ?? (downloaded.has(key) ? "Downloaded" : undefined);
    const openUrl = (
      <Action.OpenInBrowser
        title="Open URL"
        url={entry.pageUrl ?? entry.url}
        shortcut={Keyboard.Shortcut.Common.Open}
      />
    );
    return (
      <List.Item
        key={key}
        id={key}
        icon={
          unavailable
            ? { source: Icon.CircleDisabled, tintColor: Color.SecondaryText }
            : isTicked
              ? { source: Icon.CheckCircle, tintColor: Color.Blue }
              : Icon.Circle
        }
        title={entryTitle(entry)}
        subtitle={uploader}
        keywords={uploader?.split(/\s+/)}
        accessories={[
          ...(tag ? [{ tag: { value: tag, color: Color.SecondaryText } }] : []),
          ...(duration ? [{ text: durationText(duration) }] : []),
        ]}
        actions={
          // Download Selected or Select All must stay second, where it gets the
          // shortcut that the navigation title names.
          unavailable ? (
            <ActionPanel>
              {openUrl}
              {downloadOrSelectAll}
              {downloadAllAction}
            </ActionPanel>
          ) : (
            <ActionPanel>
              <Action
                title={selectActionTitle(entry, isTicked)}
                icon={isTicked ? Icon.Circle : Icon.CheckCircle}
                onAction={() => toggle(key)}
              />
              {downloadOrSelectAll}
              {downloadAllAction}
              {picks.length > 0 && picks.length < selectable.size && selectAllAction}
              {picks.length > 0 && (
                <Action title="Deselect All" icon={Icon.Circle} onAction={() => setTicked(new Set())} />
              )}
              {openUrl}
            </ActionPanel>
          )
        }
      />
    );
  };

  const emptyView = () => {
    if (isLoading) return null;
    if (failure) {
      return (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={failure.title}
          description={failure.message}
          actions={
            <ActionPanel>
              {failure.needsUpdate && (
                <Action
                  title="Update Libraries"
                  icon={Icon.Hammer}
                  shortcut={UPDATE_LIBRARIES_SHORTCUT}
                  onAction={() => push(<Updater onUpgrade={onUpgrade} />)}
                />
              )}
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={tryAgain} />
              <Action.CopyToClipboard title="Copy Error" content={failure.problems} />
            </ActionPanel>
          }
        />
      );
    }
    if (sections.length === 0) return <List.EmptyView title={`No ${listed} can be downloaded`} />;
    return (
      <List.EmptyView
        title={`No ${listed} match “${query}”`}
        description="Try part of a title."
        actions={
          // Clear Search comes first so the download keeps the ⌘↵ the title names.
          <ActionPanel>
            <Action title="Clear Search" icon={Icon.XMarkCircle} onAction={() => setQuery("")} />
            {downloadOrSelectAll}
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      isLoading={isLoading || isFilling}
      navigationTitle={
        isLoading || failure ? "Choose Videos" : chooserTitle(picks.length, selectable.size, SECOND_ACTION_KEYS, listed)
      }
      searchBarPlaceholder={`Search ${listed}...`}
      filtering={{ keepSectionOrder: true }}
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarAccessory={
        <List.Dropdown tooltip="Quality" value={quality} onChange={(value) => setQuality(value as Quality)}>
          {QUALITIES.map((value) => (
            <List.Dropdown.Item key={value} title={QUALITY_TITLES[value]} value={value} />
          ))}
        </List.Dropdown>
      }
    >
      {emptyView()}
      {sections.map((section, index) => (
        <List.Section key={index} title={section.title} subtitle={sectionSubtitle(section, ticked)}>
          {section.entries.map(row)}
        </List.Section>
      ))}
    </List>
  );
}
