import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, List, showToast, Toast, trash } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename, dirname } from "node:path";
import { useMemo } from "react";
import { journalFor } from "./lib/create-flow";
import { showFailure } from "./lib/feedback";
import { tildePath } from "./lib/actions/paths";
import type { FileOperation, OperationStatus } from "./lib/operations/types";
import { undoOperation } from "./lib/operations/undo";
import { getPrefs } from "./lib/prefs";

const STATUS: Record<OperationStatus, { text: string; color: Color }> = {
  completed: { text: "Done", color: Color.Green },
  partial: { text: "Partly undone", color: Color.Orange },
  failed: { text: "Undo refused", color: Color.Red },
  undone: { text: "Undone", color: Color.SecondaryText },
  pending: { text: "Pending", color: Color.Yellow },
};

const TYPE_ICON: Record<FileOperation["type"], string> = {
  "create-file": "new-file.png",
  "create-folder": "new-folder.png",
  copy: "copy-to.png",
  duplicate: "duplicate-files.png",
  compress: "compress-files.png",
  extract: "extract-archive.png",
  convert: "convert-files.png",
  scaffold: "create-project.png",
  process: "pdf-toolkit.png",
  sync: "compare-sync.png",
  move: "move-to.png",
  rename: "batch-rename.png",
  organize: "smart-organize.png",
  edit: "transform-text.png",
  metadata: "manage-tags.png",
};

/** Short enough to leave the title room: "now", "4m", "3h", "Dec 2". */
function ago(timestamp: number): string {
  const s = Math.round((Date.now() - timestamp) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function dayOf(timestamp: number, now = new Date()): string {
  const d = new Date(timestamp);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (d.getTime() >= start) return "Today";
  if (d.getTime() >= start - 86_400_000) return "Yesterday";
  return "Earlier";
}

/** The detail pane: what happened, when, and each item as name plus folder. */
function details(op: FileOperation): string {
  const head = [
    `**${op.label}**`,
    "",
    `${new Date(op.timestamp).toLocaleString()} · ${STATUS[op.status].text}${
      op.undoable && op.status !== "undone" ? " · ↵ to undo" : ""
    }`,
    "",
  ];
  const items = op.items
    .slice(0, 50)
    .map((i) =>
      i.originalPath && basename(i.originalPath) !== basename(i.path)
        ? `- ${basename(i.originalPath)} → **${basename(i.path)}**  \n  <sub>${tildePath(dirname(i.path))}</sub>`
        : `- **${basename(i.path)}**  \n  <sub>${i.originalPath ? `${tildePath(dirname(i.originalPath))} → ` : ""}${tildePath(dirname(i.path))}</sub>`,
    );
  const more = op.items.length > 50 ? [`- …and ${op.items.length - 50} more`] : [];
  return [...head, ...items, ...more].join("\n");
}

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  const journal = useMemo(() => journalFor(prefs), [prefs]);
  const { data, isLoading, revalidate } = usePromise(() => journal.list());

  async function undo(op: FileOperation) {
    if (prefs.confirmDestructive) {
      const ok = await confirmAlert({
        title: `Undo “${op.label}”?`,
        message: "Only unchanged items are moved back or to the Trash.",
        primaryAction: { title: "Undo", style: Alert.ActionStyle.Destructive },
      });
      if (!ok) return;
    }
    try {
      const result = await undoOperation(op, (p) => trash(p));
      await journal.setStatus(op.id, result.status);
      await showToast({
        style: result.status === "undone" ? Toast.Style.Success : Toast.Style.Failure,
        title: result.summary,
      });
      revalidate();
    } catch (error) {
      await showFailure(error, "Couldn't undo");
    }
  }

  async function clear() {
    const ok = await confirmAlert({
      title: "Clear operation history?",
      message: "Files aren't touched, but you can no longer undo these operations.",
      primaryAction: { title: "Clear", style: Alert.ActionStyle.Destructive },
    });
    if (ok) {
      await journal.clear();
      revalidate();
    }
  }

  const ops = data ?? [];
  return (
    <List
      isLoading={isLoading}
      navigationTitle="FileKit History"
      searchBarPlaceholder="Search FileKit history…"
      isShowingDetail={ops.length > 0}
    >
      <List.EmptyView
        icon={Icon.Clock}
        title={prefs.operationHistory ? "No operations yet" : "Operation history is off"}
        description="Creates, copies, moves, renames, archives and conversions show up here."
      />
      {(["Today", "Yesterday", "Earlier"] as const).map((day) => (
        <List.Section key={day} title={day}>
          {ops
            .filter((op) => dayOf(op.timestamp) === day)
            .map((op) => (
              <List.Item
                key={op.id}
                title={op.label}
                icon={TYPE_ICON[op.type]}
                accessories={[
                  // Only unusual states get a tag, so titles keep their room.
                  ...(op.status === "completed"
                    ? []
                    : [{ tag: { value: STATUS[op.status].text, color: STATUS[op.status].color } }]),
                  { text: ago(op.timestamp), tooltip: new Date(op.timestamp).toLocaleString() },
                ]}
                detail={<List.Item.Detail markdown={details(op)} />}
                actions={
                  <ActionPanel>
                    {op.undoable && op.status !== "undone" && (
                      <Action title="Undo" icon={Icon.Undo} onAction={() => undo(op)} />
                    )}
                    {op.items[0] && <Action.ShowInFinder path={op.items[0].path} />}
                    <Action.CopyToClipboard title="Copy Paths" content={op.items.map((i) => i.path).join("\n")} />
                    <Action
                      title="Clear History"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={{ modifiers: ["ctrl", "shift"], key: "x" }}
                      onAction={clear}
                    />
                  </ActionPanel>
                }
              />
            ))}
        </List.Section>
      ))}
    </List>
  );
}
