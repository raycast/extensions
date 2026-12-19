import { Action, ActionPanel, Clipboard, closeMainWindow, Icon, showToast, Toast, trash, Keyboard } from "@raycast/api";
import type { ReactNode } from "react";
import type { BrowseShortcut, PlannedAction } from "$lib/voyager/browse";
import { openWithSystemApp } from "$lib/voyager/launcher";
import { runEntryOperation } from "$lib/voyager/operations";
import type { FileSelection } from "$lib/voyager/operations";
import { DestinationSubmenu } from "./destination-submenu";
import { EditItem } from "./edit-item";
import { FileClipboardActions } from "./file-actions";
import { FolderActions } from "./folder-actions";
import { useFileOperation } from "./use-file-operation";

const SHORTCUTS: Record<BrowseShortcut, Keyboard.Shortcut> = {
  "cmd+shift+c": { modifiers: ["cmd", "shift"], key: "c" },
  "cmd+i": { modifiers: ["cmd"], key: "i" },
};

export type MutationTarget = {
  /** The folder the user is browsing, even when it has no rows. */
  directory?: FileSelection;
  canTrash: boolean;
  /** Reloads the list after an operation finishes. */
  onMutated: (destination?: string) => void;
};

export interface SharedActionPanelProps {
  /** Per-row action order. The first action is ⏎. */
  plan: PlannedAction[];
  path?: string;
  fileSelection?: FileSelection;
  file?: FileSelection;
  isFolder?: boolean;
  isDetail?: boolean;
  containingFolder?: ReactNode;
  copyTitle?: string;
  /** List pushed in from a folder row */
  target?: ReactNode;
  /** Detail view. Folders show a tree; files show a content preview. */
  detailTarget?: ReactNode;
  mutation?: MutationTarget;
  onOpenInVoyager: () => void;
}

export const SharedActionPanel = ({
  plan,
  path,
  fileSelection,
  file,
  isFolder = false,
  isDetail = false,
  containingFolder,
  copyTitle,
  target,
  detailTarget,
  mutation,
  onOpenInVoyager,
}: SharedActionPanelProps) => {
  const perform = useFileOperation((destination) => mutation?.onMutated(destination));

  async function copyPath(value: string) {
    await Clipboard.copy(value);
    await showToast({ style: Toast.Style.Success, title: "Copied Path" });
  }

  function render(planned: PlannedAction): ReactNode {
    const shortcut = planned.shortcut ? SHORTCUTS[planned.shortcut] : undefined;
    switch (planned.id) {
      case "push":
        return target ? <Action.Push key="push" title="Open" icon={Icon.Folder} target={target} /> : null;
      case "open_in_voyager":
      case "open_pinned_tab":
        return (
          <Action
            key="open"
            title="Open in Voyager"
            icon={Icon.Window}
            shortcut={shortcut}
            onAction={onOpenInVoyager}
          />
        );
      case "copy_path":
        return path ? (
          <Action
            key="copy"
            title="Copy Path"
            icon={Icon.Clipboard}
            shortcut={shortcut}
            onAction={() => copyPath(path)}
          />
        ) : null;
      case "copy_title":
        return copyTitle === undefined ? null : (
          <Action.CopyToClipboard
            key="copy-title"
            title="Copy Title"
            content={copyTitle}
            shortcut={shortcut}
            onCopy={() => void closeMainWindow()}
          />
        );
      case "open_system":
        return path ? (
          <Action
            key="system"
            title="Open with Default App"
            icon={Icon.ArrowRightCircle}
            onAction={async () => {
              if (!(await openWithSystemApp(path))) {
                await showToast({
                  style: Toast.Style.Failure,
                  title: "Couldn’t Open Item",
                  message: "Check that the item is still available, then try again.",
                });
              }
            }}
          />
        ) : null;
      case "details":
        return detailTarget ? (
          <Action.Push key="details" title="Show Details" icon={Icon.Info} shortcut={shortcut} target={detailTarget} />
        ) : null;
    }
  }

  const isCopyAction = (planned: PlannedAction) => planned.id === "copy_path" || planned.id === "copy_title";
  const copyActions = plan.filter(isCopyAction);
  const openActions = plan.filter((planned) => !isCopyAction(planned) && planned.id !== "details");
  const directory = mutation?.directory;
  return (
    <ActionPanel>
      <ActionPanel.Section>
        {openActions.map(render)}
        {file && !isDetail ? <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} /> : null}
        {file ? <Action.OpenWith title="Open with…" path={file.path} /> : null}
        {plan.filter((planned) => planned.id === "details").map(render)}
        {containingFolder ? (
          <Action.Push title="Browse Containing Folder" icon={Icon.Folder} target={containingFolder} />
        ) : null}
      </ActionPanel.Section>
      {mutation && fileSelection ? (
        <ActionPanel.Section title="Edit">
          {directory ? (
            <Action
              title="Duplicate"
              icon={Icon.Duplicate}
              shortcut={Keyboard.Shortcut.Common.Duplicate}
              onAction={() =>
                perform("duplicate", () =>
                  runEntryOperation(fileSelection, { kind: "duplicate", directory, isFolder }, trash),
                )
              }
            />
          ) : null}
          {directory ? (
            <Action.Push
              title="Rename"
              icon={Icon.TextCursor}
              shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
              target={
                <EditItem mode="rename" source={fileSelection} directory={directory} onMutated={mutation.onMutated} />
              }
            />
          ) : null}
          {(["copy", "move"] as const).map((mode) => (
            <DestinationSubmenu key={mode} mode={mode} source={fileSelection} onMutated={mutation.onMutated} />
          ))}
          {directory && !fileSelection.stat.isSymbolicLink() ? (
            <Action.Push
              title="Edit…"
              icon={Icon.Pencil}
              shortcut={Keyboard.Shortcut.Common.Edit}
              target={
                <EditItem mode="edit" source={fileSelection} directory={directory} onMutated={mutation.onMutated} />
              }
            />
          ) : null}
        </ActionPanel.Section>
      ) : null}
      {mutation?.directory ? <FolderActions directory={mutation.directory} onMutated={mutation.onMutated} /> : null}
      {copyActions.length > 0 || file ? (
        <ActionPanel.Section title="Clipboard">
          {file ? <FileClipboardActions file={file} /> : null}
          {copyActions.map(render)}
        </ActionPanel.Section>
      ) : null}
      {mutation?.canTrash && fileSelection ? (
        <ActionPanel.Section>
          <Action
            title="Move to Trash"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={{ modifiers: ["ctrl", "cmd"], key: "backspace" }}
            onAction={async () => {
              await perform("trash", () => runEntryOperation(fileSelection, { kind: "trash" }, trash));
            }}
          />
        </ActionPanel.Section>
      ) : null}
    </ActionPanel>
  );
};
