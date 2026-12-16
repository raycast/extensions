import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { DateTime } from "luxon";
import path from "path";
import { useCallback, useEffect, useRef, useState } from "react";
import { Obsidian, ObsidianTargetType } from "../obsidian";
import { ObsidianIcon } from "../utils/constants";
import { WidgetNote, WidgetNotesResult, loadWidgetNotes } from "./notes-data";

// While the card is visible the widget keeps running, so re-read the vaults regularly to pick up edits
const VISIBLE_REFRESH_MS = 60_000;

function openNoteTarget(note: WidgetNote): string {
  return Obsidian.getTarget({ type: ObsidianTargetType.OpenPath, path: note.path });
}

function folderOf(note: WidgetNote): string | undefined {
  const folder = path.dirname(note.relativePath);
  return folder === "." ? undefined : folder;
}

function subtitleOf(note: WidgetNote, showVault: boolean): string | undefined {
  const folder = folderOf(note);
  if (showVault) {
    return folder ? `${note.vault.name} · ${folder}` : note.vault.name;
  }
  return folder;
}

function relativeTime(date: Date): string {
  return DateTime.fromJSDate(date).toRelative({ style: "short" }) ?? "";
}

function NoteItem(props: { note: WidgetNote; showVault: boolean }) {
  const { note, showVault } = props;
  const accessories: Widget.Accessory[] = note.bookmarked
    ? [{ icon: { source: "bookmark.svg", tintColor: Color.SecondaryText }, tooltip: "Bookmarked" }]
    : [{ text: relativeTime(note.lastModified), tooltip: `Modified ${note.lastModified.toLocaleString()}` }];

  return (
    <Widget.List.Item
      id={note.id}
      title={note.title}
      subtitle={subtitleOf(note, showVault)}
      icon={ObsidianIcon}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action.Open title="Open in Obsidian" icon={ObsidianIcon} target={openNoteTarget(note)} />
          <Action.CopyToClipboard title="Copy Note Path" content={note.path} />
          <Action.CopyToClipboard title="Copy Note Title" content={note.title} />
        </ActionPanel>
      }
    />
  );
}

export default function NotesWidget() {
  const [result, setResult] = useState<WidgetNotesResult>();
  const [isLoading, setIsLoading] = useState(true);
  const loadingRef = useRef(false);

  const refresh = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    try {
      setResult(await loadWidgetNotes());
    } catch {
      setResult({ status: "error", message: "Couldn't read the vault" });
    } finally {
      loadingRef.current = false;
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, VISIBLE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const status = result?.status;
  const notes = result?.status === "ok" ? result.notes : [];
  const showVault = result?.status === "ok" && result.vaults.length > 1;
  const firstVault = result?.status === "ok" ? result.vaults[0] : undefined;

  let emptyState = <Widget.EmptyState title="No Notes" subtitle="Notes in your vault appear here" />;
  if (status === "no-vault") {
    emptyState = <Widget.EmptyState title="No Vault Found" subtitle="Set the path to your vault in preferences" />;
  } else if (status === "error") {
    emptyState = (
      <Widget.EmptyState
        title="Couldn't Load Notes"
        subtitle={result?.status === "error" ? result.message : undefined}
      />
    );
  }

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {status === "error" && <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={refresh} />}
          {status === "no-vault" && (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          )}
          {notes.length > 0 && (
            <Action.Open title="Open in Obsidian" icon={ObsidianIcon} target={openNoteTarget(notes[0])} />
          )}
          <Action
            title="Open Search Note"
            icon={Icon.MagnifyingGlass}
            onAction={() => launchCommand({ name: "searchNoteCommand", type: LaunchType.UserInitiated })}
          />
          <Action
            title="Open Bookmarked Notes"
            icon={{ source: "bookmark.svg" }}
            onAction={() => launchCommand({ name: "starredNotesCommand", type: LaunchType.UserInitiated })}
          />
          {firstVault && (
            <Action.Open
              title="Open Daily Note"
              icon={Icon.Calendar}
              target={Obsidian.getTarget({ type: ObsidianTargetType.DailyNote, vault: firstVault })}
            />
          )}
          {firstVault && (
            <Action.Open
              title="Open Vault"
              icon={Icon.Folder}
              target={Obsidian.getTarget({ type: ObsidianTargetType.OpenVault, vault: firstVault })}
            />
          )}
          {status !== "error" && <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />}
        </ActionPanel>
      }
    >
      {emptyState}
      {notes.map((note) => (
        <NoteItem key={note.id} note={note} showVault={showVault} />
      ))}
    </Widget.List>
  );
}
