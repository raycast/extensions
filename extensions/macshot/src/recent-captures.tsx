import {
  Action,
  ActionPanel,
  Clipboard,
  closeMainWindow,
  Color,
  Grid,
  Icon,
  Keyboard,
  showHUD,
  showInFinder,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { isMacShotInstalled, openMacShot } from "./actions";
import {
  assertCapturesExist,
  Capture,
  fullDiskAccessUrl,
  isPermissionError,
  loadCaptures,
  watchHistory,
} from "./history-store";
import { offerToInstallMacShot } from "./install";
import { copyFilesToClipboard } from "./pasteboard";
import { SaveCapturesForm } from "./save-captures-form";

// Kept, because creating them is slow and every capture is formatted on every key typed.
const fullDateFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

export default function Command() {
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [isInstalled, setIsInstalled] = useState(true);
  const [error, setError] = useState<unknown>();
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [searchText, setSearchText] = useState("");
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());

  const reload = useCallback(async () => {
    setIsLoading(true);
    try {
      const captures = await loadCaptures();
      // Only matters without captures, and listing every application takes time.
      setIsInstalled(captures.length > 0 || (await isMacShotInstalled()));
      setCaptures(captures);
      setError(undefined);
    } catch (error) {
      setCaptures([]);
      setError(error);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    reload();
    // Raycast's Quick Look crashes on a deleted file, so don't keep showing captures macshot has removed.
    return watchHistory(reload);
  }, [reload]);

  // Filtered here rather than by Raycast, so Select All only selects what is shown.
  const visibleCaptures = captures.filter(
    (capture) => (filter === "all" || capture.hasAnnotations) && matchesSearch(capture, searchText),
  );
  // Built from every capture, so changing the filter or search keeps the selection.
  const selected = captures.filter((capture) => selectedIds.has(capture.id));

  function toggleSelection(capture: Capture) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (!next.delete(capture.id)) {
        next.add(capture.id);
      }
      return next;
    });
  }

  return (
    <Grid
      isLoading={isLoading}
      columns={4}
      aspectRatio="3/2"
      fit={Grid.Fit.Contain}
      filtering={false}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search by date or size"
      searchBarAccessory={
        <Grid.Dropdown tooltip="Filter Captures" onChange={setFilter}>
          <Grid.Dropdown.Item title="All Captures" value="all" />
          <Grid.Dropdown.Item title="Annotated" value="annotated" />
        </Grid.Dropdown>
      }
    >
      {!isLoading && (
        <EmptyView error={error} isInstalled={isInstalled} isFiltered={captures.length > 0} onReload={reload} />
      )}
      {groupByDay(visibleCaptures).map(([day, dayCaptures]) => (
        <Grid.Section key={day} title={day}>
          {dayCaptures.map((capture) => (
            <CaptureItem
              key={capture.id}
              capture={capture}
              day={day}
              selected={selected}
              onToggleSelection={() => toggleSelection(capture)}
              onSelectAll={() => setSelectedIds(new Set(visibleCaptures.map((capture) => capture.id)))}
              onClearSelection={() => setSelectedIds(new Set())}
              onReload={reload}
            />
          ))}
        </Grid.Section>
      ))}
    </Grid>
  );
}

interface CaptureItemProps {
  capture: Capture;
  day: string;
  selected: Capture[];
  onToggleSelection: () => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onReload: () => void;
}

function CaptureItem({
  capture,
  day,
  selected,
  onToggleSelection,
  onSelectAll,
  onClearSelection,
  onReload,
}: CaptureItemProps) {
  /** Files can disappear while the list is open, so check first, and refresh the list if anything fails. */
  async function runOnCaptures(captures: Capture[], failureTitle: string, action: () => Promise<void>) {
    try {
      assertCapturesExist(captures);
      await action();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: failureTitle,
        message: error instanceof Error ? error.message : String(error),
      });
      onReload();
    }
  }

  const isSelected = selected.includes(capture);
  const selectedCount = `${selected.length} Selected ${selected.length === 1 ? "Capture" : "Captures"}`;
  const title = formatTime(capture.date);

  return (
    <Grid.Item
      content={{ source: capture.thumbnailPath }}
      title={title}
      subtitle={`${capture.width} × ${capture.height}`}
      accessory={getAccessory(capture, isSelected)}
      quickLook={{ path: capture.imagePath, name: `${day}, ${title}` }}
      actions={
        <ActionPanel>
          {selected.length > 0 && (
            <ActionPanel.Section>
              <Action
                title={`Copy ${selectedCount}`}
                icon={Icon.CopyClipboard}
                onAction={() => runOnCaptures(selected, "Could not copy captures", () => copyCaptures(selected))}
              />
              <Action.Push
                title={`Save ${selectedCount}`}
                icon={Icon.SaveDocument}
                shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
                target={<SaveCapturesForm captures={selected} />}
              />
            </ActionPanel.Section>
          )}
          <ActionPanel.Section>
            <Action
              title="Copy Capture"
              icon={Icon.CopyClipboard}
              onAction={() => runOnCaptures([capture], "Could not copy capture", () => copyCapture(capture))}
            />
            <Action
              title="Edit in macshot"
              icon={Icon.Pencil}
              shortcut={Keyboard.Shortcut.Common.Edit}
              onAction={() =>
                runOnCaptures([capture], "Could not edit capture", () =>
                  openMacShot("edit", "Edit Capture", { id: capture.id }),
                )
              }
            />
            <Action
              title="Paste Capture"
              icon={Icon.CopyClipboard}
              shortcut={{ modifiers: ["cmd", "shift"], key: "enter" }}
              onAction={() =>
                runOnCaptures([capture], "Could not paste capture", () => Clipboard.paste({ file: capture.imagePath }))
              }
            />
            <Action.Push
              title="Save to Folder"
              icon={Icon.SaveDocument}
              shortcut={Keyboard.Shortcut.Common.Save}
              target={<SaveCapturesForm captures={[capture]} />}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title={isSelected ? "Deselect" : "Select"}
              icon={isSelected ? Icon.Circle : Icon.CheckCircle}
              shortcut={{ modifiers: ["cmd"], key: "t" }}
              onAction={onToggleSelection}
            />
            <Action
              title="Select All"
              icon={Icon.CheckList}
              shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
              onAction={onSelectAll}
            />
            {selected.length > 0 && (
              <Action
                title="Clear Selection"
                icon={Icon.XMarkCircle}
                shortcut={{ modifiers: ["cmd", "opt"], key: "x" }}
                onAction={onClearSelection}
              />
            )}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
            <Action
              title="Show in Finder"
              icon={Icon.Finder}
              shortcut={{ modifiers: ["cmd", "opt"], key: "f" }}
              onAction={() => runOnCaptures([capture], "Could not show in Finder", () => showCapture(capture))}
            />
          </ActionPanel.Section>
          <ReloadAction onReload={onReload} />
        </ActionPanel>
      }
    />
  );
}

/** Every word typed has to appear in the day, time or size. */
function matchesSearch(capture: Capture, searchText: string): boolean {
  const { date, width, height } = capture;
  const text = `${formatDay(date)} ${formatFullDate(date)} ${formatTime(date)} ${width} × ${height} ${width}x${height}`;
  const words = searchText.toLowerCase().split(/\s+/).filter(Boolean);
  return words.every((word) => text.toLowerCase().includes(word));
}

function getAccessory(capture: Capture, isSelected: boolean): Grid.Item.Accessory | undefined {
  if (isSelected) {
    return { icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Selected" };
  }
  return capture.hasAnnotations ? { icon: Icon.Pencil, tooltip: "Annotated" } : undefined;
}

async function copyCapture(capture: Capture) {
  await Clipboard.copy({ file: capture.imagePath });
  await showHUD("Copied to Clipboard");
}

/** Does what Action.ShowInFinder does, which crashes if the file is gone. */
async function showCapture(capture: Capture) {
  await showInFinder(capture.imagePath);
  await closeMainWindow();
}

async function copyCaptures(captures: Capture[]) {
  await copyFilesToClipboard(captures.map((capture) => capture.imagePath));
  await showHUD(`Copied ${captures.length} ${captures.length === 1 ? "capture" : "captures"}`);
}

interface EmptyViewProps {
  error: unknown;
  isInstalled: boolean;
  isFiltered: boolean;
  onReload: () => void;
}

function EmptyView({ error, isInstalled, isFiltered, onReload }: EmptyViewProps) {
  if (isPermissionError(error)) {
    return (
      <Grid.EmptyView
        icon={Icon.Lock}
        title="Raycast Can't Read macshot's History"
        description="Give Raycast Full Disk Access in System Settings, then restart Raycast. You can also use macshot's own history window."
        actions={
          <ActionPanel>
            <Action
              title="Open History in macshot"
              icon={Icon.Image}
              onAction={() => openMacShot("history", "Open History")}
            />
            <Action.Open title="Open Full Disk Access Settings" icon={Icon.Gear} target={fullDiskAccessUrl} />
            <ReloadAction onReload={onReload} />
          </ActionPanel>
        }
      />
    );
  }

  if (error) {
    return (
      <Grid.EmptyView
        icon={Icon.Warning}
        title="Could Not Load History"
        description={error instanceof Error ? error.message : String(error)}
        actions={
          <ActionPanel>
            <ReloadAction onReload={onReload} />
          </ActionPanel>
        }
      />
    );
  }

  // Also shown when the search text matches nothing.
  if (isFiltered) {
    return (
      <Grid.EmptyView
        icon={Icon.MagnifyingGlass}
        title="No Matching Captures"
        description="Try another search, or switch the filter to All Captures."
        actions={
          <ActionPanel>
            <ReloadAction onReload={onReload} />
          </ActionPanel>
        }
      />
    );
  }

  if (!isInstalled) {
    return (
      <Grid.EmptyView
        icon={Icon.Download}
        title="macshot Isn't Installed"
        description="Install it to take captures and see them here."
        actions={
          <ActionPanel>
            <Action
              title="Install"
              icon={Icon.Download}
              onAction={async () => {
                await offerToInstallMacShot(isMacShotInstalled);
                onReload();
              }}
            />
            <ReloadAction onReload={onReload} />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <Grid.EmptyView
      icon={Icon.Image}
      title="No Captures Yet"
      description="Screenshots you take with macshot appear here."
      actions={
        <ActionPanel>
          <Action title="Capture Area" icon={Icon.Camera} onAction={() => openMacShot("capture", "Capture Area")} />
          <ReloadAction onReload={onReload} />
        </ActionPanel>
      }
    />
  );
}

function ReloadAction({ onReload }: { onReload: () => void }) {
  return (
    <Action title="Reload" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={onReload} />
  );
}

function groupByDay(captures: Capture[]): [string, Capture[]][] {
  const groups = new Map<string, Capture[]>();
  for (const capture of captures) {
    const day = formatDay(capture.date);
    groups.set(day, [...(groups.get(day) ?? []), capture]);
  }
  return [...groups];
}

function formatDay(date: Date): string {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.toDateString() === new Date().toDateString()) {
    return "Today";
  }
  if (date.toDateString() === yesterday.toDateString()) {
    return "Yesterday";
  }
  return formatFullDate(date);
}

function formatFullDate(date: Date): string {
  return fullDateFormat.format(date);
}

function formatTime(date: Date): string {
  // Newer runtimes put a narrow no-break space before AM/PM, which nobody types in a search.
  return timeFormat.format(date).replace(/\s/g, " ");
}
