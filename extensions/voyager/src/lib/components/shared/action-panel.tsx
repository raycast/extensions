import {
  Action,
  ActionPanel,
  Clipboard,
  closeMainWindow,
  Icon,
  showToast,
  Toast,
  trash,
  type Keyboard,
} from "@raycast/api";
import { useRef, type ReactNode } from "react";
import type { BrowseShortcut, PlannedAction } from "$lib/voyager/browse";
import { openWithSystemApp, revealInFinder } from "$lib/voyager/launcher";
import { runEntryOperation } from "$lib/voyager/operations";
import type { EntryOperation, FileSelection, OperationOutcome } from "$lib/voyager/operations";

const SHORTCUTS: Record<BrowseShortcut, Keyboard.Shortcut> = {
  "cmd+o": { modifiers: ["cmd"], key: "o" },
  "cmd+shift+c": { modifiers: ["cmd", "shift"], key: "c" },
  "cmd+shift+f": { modifiers: ["cmd", "shift"], key: "f" },
  "cmd+i": { modifiers: ["cmd"], key: "i" },
};

export function FileOpenAction({
  kind,
  path,
  shortcut,
}: {
  kind: "reveal" | "open_system";
  path: string;
  shortcut?: Keyboard.Shortcut;
}) {
  const reveal = kind === "reveal";
  return (
    <Action
      title={reveal ? "Show in Finder" : "Open with Default App"}
      icon={reveal ? Icon.MagnifyingGlass : Icon.ArrowRightCircle}
      shortcut={shortcut}
      onAction={async () => {
        const opened = await (reveal ? revealInFinder(path) : openWithSystemApp(path));
        if (!opened) {
          await showToast({
            style: Toast.Style.Failure,
            title: reveal ? "Couldn’t Show Item in Finder" : "Couldn’t Open Item",
            message: "Check that the item is still available, then try again.",
          });
        }
      }}
    />
  );
}

export type MutationTarget = {
  /** Copy and move destination candidates. Built by the page from the current list context. */
  destinations: { name: string; directory: FileSelection }[];
  canTrash: boolean;
  /** Reloads the list after an operation finishes. */
  onMutated: () => void;
};

export interface SharedActionPanelProps {
  /** Per-row action order. The first action is ⏎. */
  plan: PlannedAction[];
  path?: string;
  fileSelection?: FileSelection;
  copyTitle?: string;
  /** List pushed in from a folder row */
  target?: ReactNode;
  /** Detail view. Folders show a tree; files show a content preview. */
  detailTarget?: ReactNode;
  /** Copy, move, and trash operations. The section only appears when a path exists. */
  mutation?: MutationTarget;
  onOpenInVoyager: () => void;
}

export const SharedActionPanel = ({
  plan,
  path,
  fileSelection,
  copyTitle,
  target,
  detailTarget,
  mutation,
  onOpenInVoyager,
}: SharedActionPanelProps) => {
  const isMutating = useRef(false);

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
      case "reveal":
      case "open_system":
        return path ? <FileOpenAction key={planned.id} kind={planned.id} path={path} shortcut={shortcut} /> : null;
      case "details":
        return detailTarget ? (
          <Action.Push key="details" title="Show Details" icon={Icon.Info} shortcut={shortcut} target={detailTarget} />
        ) : null;
    }
  }

  async function mutate(operation: EntryOperation) {
    if (!mutation || !fileSelection || isMutating.current) return;
    const titles = {
      copy: ["Copying…", "Copied", "Failed to Copy Item"],
      move: ["Moving…", "Moved", "Failed to Move Item"],
      trash: ["Moving to Trash…", "Moved to Trash", "Failed to Move Item to Trash"],
    } as const;
    const [running, done, failed] = titles[operation.kind];
    isMutating.current = true;
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: running });
      const outcome = await runEntryOperation(fileSelection, operation, trash);
      toast.style = outcome === "done" ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = outcome === "done" ? done : failed;
      toast.message = outcomeMessage(outcome);
      if (
        operation.kind === "trash" ||
        outcome === "done" ||
        outcome === "target_missing" ||
        outcome === "unconfirmed" ||
        outcome === "recovery_required"
      )
        mutation.onMutated();
    } finally {
      isMutating.current = false;
    }
  }

  const isCopyAction = (planned: PlannedAction) => planned.id === "copy_path" || planned.id === "copy_title";
  const copyActions = plan.filter(isCopyAction);
  const openActions = plan.filter((planned) => !isCopyAction(planned));
  return (
    <ActionPanel>
      <ActionPanel.Section>{openActions.map(render)}</ActionPanel.Section>
      {mutation && fileSelection && (mutation.destinations.length > 0 || mutation.canTrash) ? (
        <ActionPanel.Section title="Copy & Move">
          {mutation.destinations.map(({ name, directory }) => (
            <Action
              key={`copy-${directory.path}`}
              title={`Copy to ${name}`}
              icon={Icon.Duplicate}
              onAction={() => void mutate({ kind: "copy", directory })}
            />
          ))}
          {mutation.destinations.map(({ name, directory }) => (
            <Action
              key={`move-${directory.path}`}
              title={`Move to ${name}`}
              icon={Icon.ArrowRightCircle}
              onAction={() => void mutate({ kind: "move", directory })}
            />
          ))}
          {mutation.canTrash ? (
            <Action
              key="trash"
              title="Move to Trash"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={{ modifiers: ["ctrl", "cmd"], key: "backspace" }}
              onAction={() => void mutate({ kind: "trash" })}
            />
          ) : null}
        </ActionPanel.Section>
      ) : null}
      {copyActions.length > 0 ? <ActionPanel.Section>{copyActions.map(render)}</ActionPanel.Section> : null}
    </ActionPanel>
  );
};

function outcomeMessage(outcome: OperationOutcome): string | undefined {
  switch (outcome) {
    case "target_missing":
      return "The item or destination changed. Select it again.";
    case "destination_exists":
      return "An item with the same name already exists there.";
    case "permission_denied":
      return "Raycast doesn't have access to the item or destination.";
    case "unconfirmed":
      return "Check the item and destination in Finder before trying again.";
    case "recovery_required":
      return "Look for the item in a Voyager Recovery folder at its original location.";
    default:
      return undefined;
  }
}
