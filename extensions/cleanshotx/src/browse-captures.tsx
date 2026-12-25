import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  getPreferenceValues,
  Grid,
  Icon,
  Keyboard,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { constants } from "node:fs";
import { copyFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { useMemo, useState } from "react";
import { Capture, getCaptures } from "./history";
import {
  copyErrorAction,
  copyFilesToClipboard,
  getErrorMessage,
  launchCleanShotForFiles,
  showError,
  showFailure,
} from "./utils";

type TimeRange = "all" | "hour" | "today" | "week";

/**
 * The choices for the "Paste Shortcut" preference. None of them is ⌘↵, which Raycast always gives
 * to the second action in the panel, and none is used by another action of this command.
 */
const PASTE_SHORTCUTS: Record<Preferences.BrowseCaptures["pasteShortcut"], Keyboard.Shortcut | undefined> = {
  "cmd+shift+enter": { modifiers: ["cmd", "shift"], key: "enter" },
  "cmd+shift+v": { modifiers: ["cmd", "shift"], key: "v" },
  "opt+enter": { modifiers: ["opt"], key: "enter" },
  none: undefined,
};

const TIME_RANGES: { id: TimeRange; title: string }[] = [
  { id: "all", title: "All Captures" },
  { id: "hour", title: "Last Hour" },
  { id: "today", title: "Today" },
  { id: "week", title: "Last 7 Days" },
];

export default function Command() {
  const {
    data: captures = [],
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(getCaptures, [], {
    onError: async (error) => {
      await showError("Could not read captures", error);
    },
  });
  const { pasteShortcut } = getPreferenceValues<Preferences.BrowseCaptures>();
  const [range, setRange] = useState<TimeRange>("all");
  const [searchText, setSearchText] = useState("");
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [anchorPath, setAnchorPath] = useState<string | null>(null);

  // The grid does not filter on its own: this one list is what is displayed, what a range extends
  // over and what "Save All Shown" saves, so the three can never disagree.
  const shown = useMemo(
    () => captures.filter((capture) => isWithinRange(capture, range) && matchesSearch(capture, searchText)),
    [captures, range, searchText],
  );
  const selection = useMemo(() => new Set(selectedPaths), [selectedPaths]);
  // Built from every capture, not just the visible ones, so changing the time range or the search
  // keeps the selection.
  const selected = useMemo(() => captures.filter((capture) => selection.has(capture.path)), [captures, selection]);

  function startRange(capture: Capture) {
    setAnchorPath(capture.path);
    setSelectedPaths([capture.path]);
  }

  function extendRange(capture: Capture) {
    const from = anchorPath === null ? -1 : shown.findIndex((item) => item.path === anchorPath);
    const to = shown.findIndex((item) => item.path === capture.path);
    if (from === -1 || to === -1) {
      startRange(capture);
      return;
    }

    const [first, last] = from <= to ? [from, to] : [to, from];
    setSelectedPaths(shown.slice(first, last + 1).map((item) => item.path));
  }

  function toggleSelection(capture: Capture) {
    setAnchorPath(capture.path);
    setSelectedPaths((current) =>
      current.includes(capture.path) ? current.filter((path) => path !== capture.path) : [...current, capture.path],
    );
  }

  function clearSelection() {
    setSelectedPaths([]);
    setAnchorPath(null);
  }

  async function copySelected() {
    try {
      await copyFilesToClipboard(selected.map((capture) => capture.path));
      await showHUD(selected.length === 1 ? "Copied 1 Capture" : `Copied ${selected.length} Captures`);
    } catch (error) {
      await showError("Could not copy captures", error);
    }
  }

  return (
    <Grid
      isLoading={isLoading}
      columns={4}
      aspectRatio="4/3"
      fit={Grid.Fit.Fill}
      filtering={false}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search by app, window title, or file name"
      searchBarAccessory={
        <Grid.Dropdown tooltip="Time Range" value={range} onChange={(value) => setRange(value as TimeRange)}>
          {TIME_RANGES.map((timeRange) => (
            <Grid.Dropdown.Item key={timeRange.id} value={timeRange.id} title={timeRange.title} />
          ))}
        </Grid.Dropdown>
      }
    >
      {error && captures.length === 0 ? (
        <Grid.EmptyView
          icon={Icon.Warning}
          title="Could Not Read Captures"
          description={getErrorMessage(error)}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <Grid.EmptyView icon={Icon.Image} {...describeEmptyState(captures.length, searchText)} />
      )}
      <Grid.Section title={selected.length > 0 ? `${selected.length} Selected` : undefined}>
        {shown.map((capture) => (
          <Grid.Item
            key={capture.path}
            content={capture.isImage ? { source: capture.path } : { fileIcon: capture.path }}
            title={capture.app ?? capture.filename}
            subtitle={formatTimestamp(capture.createdAt)}
            accessory={selection.has(capture.path) ? { icon: Icon.CheckCircle, tooltip: "Selected" } : undefined}
            actions={
              <ActionPanel>
                {selected.length > 0 && (
                  <ActionPanel.Section>
                    <Action title="Copy Selected Images" icon={Icon.CopyClipboard} onAction={copySelected} />
                    <Action.Push
                      title="Save Selected to Folder"
                      icon={Icon.Download}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
                      target={<SaveCapturesForm captures={selected} />}
                    />
                  </ActionPanel.Section>
                )}
                <ActionPanel.Section>
                  <Action title="Copy Image to Clipboard" icon={Icon.Clipboard} onAction={() => copyImage(capture)} />
                  <Action
                    title="Paste to Frontmost App"
                    icon={Icon.Text}
                    shortcut={PASTE_SHORTCUTS[pasteShortcut]}
                    onAction={() => pasteImage(capture)}
                  />
                  <Action
                    title="Open in Annotate"
                    icon={Icon.Pencil}
                    shortcut={{ modifiers: ["cmd"], key: "o" }}
                    onAction={() => openInAnnotate(capture)}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    title="Start Range Here"
                    icon={Icon.ArrowRight}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "b" }}
                    onAction={() => startRange(capture)}
                  />
                  <Action
                    title="Extend Range to Here"
                    icon={Icon.ArrowRightCircle}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
                    onAction={() => extendRange(capture)}
                  />
                  <Action
                    title="Toggle Selection"
                    icon={Icon.CheckCircle}
                    shortcut={{ modifiers: ["cmd"], key: "t" }}
                    onAction={() => toggleSelection(capture)}
                  />
                  {selected.length > 0 && (
                    <Action
                      title="Clear Selection"
                      icon={Icon.XMarkCircle}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
                      onAction={clearSelection}
                    />
                  )}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action.Push
                    title="Save Capture to Folder"
                    icon={Icon.SaveDocument}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "s" }}
                    target={<SaveCapturesForm captures={[capture]} />}
                  />
                  <Action.Push
                    title="Save All Shown to Folder"
                    icon={Icon.Download}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                    target={<SaveCapturesForm captures={shown} />}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action.ShowInFinder path={capture.path} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} />
                  <Action.CopyToClipboard
                    title="Copy File Path"
                    content={capture.path}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
      </Grid.Section>
    </Grid>
  );
}

function SaveCapturesForm({ captures }: { captures: Capture[] }) {
  const { pop } = useNavigation();

  async function handleSubmit(values: { destination: string[] }) {
    const destination = values.destination[0];
    if (!destination) {
      await showFailure("Choose a destination folder");
      return;
    }

    const toast = await showToast({ style: Toast.Style.Animated, title: "Saving captures" });
    const results = await Promise.allSettled(captures.map((capture) => saveCapture(capture, destination)));
    const failed = results.filter((result) => result.status === "rejected").length;

    if (failed === results.length) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not save captures";
      toast.message = getErrorMessage(results.find((result) => result.status === "rejected"));
      toast.primaryAction = copyErrorAction(`${toast.title}: ${toast.message}`);
      return;
    }

    toast.style = Toast.Style.Success;
    toast.title = failed === 0 ? "Saved captures" : "Saved some captures";
    toast.message =
      failed === 0
        ? `${results.length} saved to ${basename(destination)}`
        : `${results.length - failed} of ${results.length} saved, ${failed} failed`;
    pop();
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Captures" icon={Icon.SaveDocument} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description
        text={captures.length === 1 ? "1 capture will be copied." : `${captures.length} captures will be copied.`}
      />
      <Form.FilePicker
        id="destination"
        title="Destination"
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
      />
    </Form>
  );
}

/** Copies a capture without ever overwriting an existing file, adding " (2)", " (3)" and so on. */
async function saveCapture(capture: Capture, destination: string): Promise<void> {
  const extension = extname(capture.filename);
  const stem = basename(capture.filename, extension);

  for (let attempt = 1; attempt <= 100; attempt++) {
    const suffix = attempt === 1 ? "" : ` (${attempt})`;
    try {
      await copyFile(capture.path, join(destination, `${stem}${suffix}${extension}`), constants.COPYFILE_EXCL);
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }

  throw new Error(`Too many files named ${stem} in that folder`);
}

async function copyImage(capture: Capture) {
  try {
    await Clipboard.copy({ file: capture.path });
    await showHUD("Copied to Clipboard");
  } catch (error) {
    await showError("Could not copy capture", error);
  }
}

async function pasteImage(capture: Capture) {
  try {
    await Clipboard.paste({ file: capture.path });
    await showHUD("Pasted Capture");
  } catch (error) {
    await showError("Could not paste capture", error);
  }
}

async function openInAnnotate(capture: Capture) {
  try {
    await launchCleanShotForFiles("annotate", capture.path, "ask");
  } catch (error) {
    await showError("Could not open capture in Annotate", error);
  }
}

function matchesSearch(capture: Capture, searchText: string): boolean {
  const words = searchText.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;

  const haystack = [capture.app, capture.windowTitle, capture.filename].filter(Boolean).join("\n").toLowerCase();
  return words.every((word) => haystack.includes(word));
}

function describeEmptyState(captureCount: number, searchText: string): { title: string; description: string } {
  if (captureCount === 0) {
    return {
      title: "No Captures Yet",
      description: "Take a screenshot with CleanShot X and it will show up here.",
    };
  }
  if (searchText.trim().length > 0) {
    return {
      title: "No Matching Captures",
      description: "Try a different search or a wider time range.",
    };
  }
  return {
    title: "No Captures in This Time Range",
    description: "Pick a wider time range to see older captures.",
  };
}

function isWithinRange(capture: Capture, range: TimeRange): boolean {
  if (range === "all") return true;

  const created = capture.createdAt.getTime();
  if (range === "hour") return Date.now() - created <= 60 * 60 * 1000;
  if (range === "week") return Date.now() - created <= 7 * 24 * 60 * 60 * 1000;

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  return created >= startOfToday.getTime();
}

function formatTimestamp(date: Date): string {
  const isToday = date.toDateString() === new Date().toDateString();
  return isToday
    ? date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
