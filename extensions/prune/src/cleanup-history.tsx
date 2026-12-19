import { Action, ActionPanel, Icon, List, Toast, confirmAlert, showToast } from "@raycast/api";
import { useRef, useState } from "react";
import { ReportList, formatBytes, runJSON, useReport } from "./report";

type Item = { id: string; name: string; originalPath: string; size: number; state: string };
type Entry = { id: string; date: string; items: Item[] };
const labels: Record<string, string> = {
  inTrash: "In Trash",
  restored: "Restored",
  deleted: "Deleted",
  pruned: "Removed",
  untracked: "Untracked",
};

export default function Command() {
  const { data, refresh, ...state } = useReport<Entry[]>(["history", "--limit", "25", "--json"]);
  return (
    <ReportList title="Cleanup History" {...state} empty="No Cleanups Recorded Yet">
      {data?.map((entry) => {
        const date = new Date(entry.date).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
        return (
          <List.Item
            key={entry.id}
            icon={Icon.Clock}
            title={date}
            subtitle={`${entry.items.length} ${entry.items.length === 1 ? "item" : "items"}`}
            accessories={[{ text: formatBytes(entry.items.reduce((sum, item) => sum + item.size, 0)) }]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="View Cleanup"
                  icon={Icon.List}
                  target={<Items items={entry.items} onRestore={refresh} />}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </ReportList>
  );
}

function Items({ items, onRestore }: { items: Item[]; onRestore: () => void }) {
  const [restored, setRestored] = useState<string[]>([]);
  const running = useRef(false);
  async function restore(item: Item) {
    if (running.current) return;
    running.current = true;
    try {
      const args = ["history", "restore-item", item.id, "--json"];
      const plan = await runJSON<{ originalPath: string }>(args);
      if (plan.originalPath !== item.originalPath)
        throw new Error("The original path changed. Refresh Cleanup History.");
      const ok = await confirmAlert({
        title: "Restore " + item.name + "?",
        message: plan.originalPath,
        primaryAction: { title: "Restore" },
        dismissAction: { title: "Cancel" },
      });
      if (!ok) return;
      const result = await runJSON<{ historySaved: boolean }>([...args, "--yes"]);
      setRestored((ids) => [...ids, item.id]);
      onRestore();
      await showToast({
        style: result.historySaved ? Toast.Style.Success : Toast.Style.Failure,
        title: result.historySaved ? "Restored from Trash" : "Restored, but history could not be updated",
      });
    } catch (err) {
      await showToast({ style: Toast.Style.Failure, title: "Could Not Restore", message: (err as Error).message });
    } finally {
      running.current = false;
    }
  }
  return (
    <List navigationTitle="Cleanup Details" searchBarPlaceholder="Filter items">
      {items.map((item) => (
        <List.Item
          key={item.id}
          icon={Icon.Document}
          title={item.name}
          subtitle={item.originalPath}
          accessories={[
            { text: restored.includes(item.id) ? "Restored" : (labels[item.state] ?? "Unknown") },
            { text: formatBytes(item.size) },
          ]}
          actions={
            <ActionPanel>
              {item.state === "inTrash" && !restored.includes(item.id) && (
                <Action title="Restore from Trash…" icon={Icon.ArrowCounterClockwise} onAction={() => restore(item)} />
              )}
              <Action.CopyToClipboard title="Copy Original Path" content={item.originalPath} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
