import { Action, ActionPanel, Color, Icon, Keyboard, List, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { dedupeEntries, readLink, type Entry, type ReadResult } from "../lib/batch-entries.js";
import { QUALITIES, QUALITY_TITLES, type Quality } from "../lib/batch-quality.js";
import { BATCH_LIMIT, startBatch } from "../lib/batch-start.js";
import {
  alreadyRunningMessage,
  chooserTitle,
  downloadedKeys,
  durationText,
  entryTitle,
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
import { UPDATE_LIBRARIES_SHORTCUT } from "../lib/shortcuts.js";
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
  const [isLoading, setIsLoading] = useState(links.length > 0);
  const [isFilling, setIsFilling] = useState(false);
  const [failure, setFailure] = useState<{ title: string; message: string; problems: string; needsUpdate: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const [quality, setQuality] = useState<Quality>(props.quality ?? "best");
  const [query, setQuery] = useState("");
  const isStartingRef = useRef(false);
  const readFailedRef = useRef(false);

  const { results, downloaded, ticked } = chooser;
  const sections = toSections(results);
  const selectable = selectableKeys(sections);
  const picks = tickedPicks(sections, ticked);

  const setTicked = (ticked: ReadonlySet<string>) => setChooser((current) => ({ ...current, ticked }));
  const toggle = (key: string) =>
    setChooser((current) => {
      const ticked = new Set(current.ticked);
      if (!ticked.delete(key)) ticked.add(key);
      return { ...current, ticked };
    });

  useEffect(() => {
    if (links.length === 0) return;
    const controller = new AbortController();
    const { signal } = controller;

    const read = async () => {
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

      setIsLoading(false);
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
    };

    void read();
    return () => controller.abort();
  }, [links, attempt]);

  useEffect(() => {
    const untitled = opened.flatMap(({ entries }) => entries).filter(needsDetails);
    if (untitled.length === 0) return;
    const controller = new AbortController();
    const { signal } = controller;
    setIsFilling(true);
    void fillEntryDetails(
      untitled,
      (entry) => readEntryDetails(entry.url, getytdlPath(), signal),
      (key, details) => setChooser((current) => ({ ...current, results: withDetails(current.results, key, details) })),
      signal,
    ).finally(() => {
      if (!signal.aborted) setIsFilling(false);
    });
    return () => controller.abort();
  }, [opened]);

  const tryAgain = () => {
    readFailedRef.current = false;
    setFailure(undefined);
    setIsLoading(true);
    setAttempt((current) => current + 1);
  };

  // The updater can finish more than once, and a second read would reset the ticks.
  const onUpgrade = () => {
    if (readFailedRef.current) tryAgain();
  };

  const downloadSelected = async () => {
    if (isStartingRef.current) return;
    isStartingRef.current = true;
    const count = plural(Math.min(picks.length, BATCH_LIMIT), "Download");
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: `Starting ${count}` });
      const { batchId, started, conflicts, total } = await startBatch(picks, quality, {
        downloadFolder: downloadPath,
        ytdlPath: getytdlPath(),
        ffmpegPath: getffmpegPath(),
      });
      // Downloading again then takes the next ones.
      setChooser((current) => ({ ...current, ticked: withoutSubmitted(current.ticked, picks) }));
      if (started.length === 0) {
        const message = alreadyRunningMessage(total);
        await showFailureToast(message, { title: "Already Running", primaryAction: copyErrorAction(message) });
        return;
      }
      await toast.hide().catch(() => undefined);
      props.onStarted(batchId, startedToast({ started: started.length, conflicts: conflicts.length, total }));
    } catch (error) {
      await showFailureToast(error, {
        title: `Could Not Start ${count}`,
        primaryAction: copyErrorAction(error instanceof Error ? error.message : String(error)),
      });
    } finally {
      isStartingRef.current = false;
    }
  };

  const selectAllAction = <Action title="Select All" icon={Icon.CheckList} onAction={() => setTicked(selectable)} />;
  const downloadOrSelectAll =
    picks.length > 0 ? (
      <Action title="Download Selected" icon={Icon.Download} onAction={downloadSelected} />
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
            </ActionPanel>
          ) : (
            <ActionPanel>
              <Action
                title={isTicked ? "Deselect Video" : "Select Video"}
                icon={isTicked ? Icon.Circle : Icon.CheckCircle}
                onAction={() => toggle(key)}
              />
              {downloadOrSelectAll}
              {picks.length > 0 && selectAllAction}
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
    if (sections.length === 0) return <List.EmptyView title="No videos can be downloaded" />;
    return (
      <List.EmptyView
        title={`No videos match “${query}”`}
        description="Try part of a title."
        actions={<ActionPanel>{downloadOrSelectAll}</ActionPanel>}
      />
    );
  };

  return (
    <List
      isLoading={isLoading || isFilling}
      navigationTitle={
        isLoading || failure ? "Choose Videos" : chooserTitle(picks.length, selectable.size, SECOND_ACTION_KEYS)
      }
      searchBarPlaceholder="Search videos..."
      filtering={{ keepSectionOrder: true }}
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
