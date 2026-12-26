import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { raycastStorage } from "../../lib/storage/kv";
import type { Preferences } from "../../lib/prefs";
import { createRunStore, runReport, type WorkflowRun } from "../../lib/workflows/history";
import { RunResultView } from "./RunResultView";

const STATUS: Record<WorkflowRun["status"], { text: string; color: Color }> = {
  success: { text: "Done", color: Color.Green },
  partial: { text: "Partial", color: Color.Orange },
  failed: { text: "Failed", color: Color.Red },
  cancelled: { text: "Cancelled", color: Color.SecondaryText },
  "rolled-back": { text: "Rolled back", color: Color.Purple },
};

/** The last 50 workflow runs, with step logs, reports and Roll Back. */
export function RunHistoryView({ prefs, workflowId }: { prefs: Preferences; workflowId?: string }) {
  const { data, isLoading } = usePromise(() => createRunStore(raycastStorage).read());
  const runs = (data ?? []).filter((r) => !workflowId || r.workflowId === workflowId);
  return (
    <List
      searchBarPlaceholder="Search workflow runs…"
      isLoading={isLoading}
      isShowingDetail={runs.length > 0}
      navigationTitle="Workflow Runs"
    >
      <List.EmptyView icon={{ source: "run-workflow.png" }} title="No runs yet" />
      {runs.map((r) => (
        <List.Item
          key={r.id}
          title={r.workflowName}
          accessories={[
            { tag: { value: STATUS[r.status].text, color: STATUS[r.status].color } },
            { date: new Date(r.startedAt) },
          ]}
          detail={<List.Item.Detail markdown={runReport(r)} />}
          actions={
            <ActionPanel>
              <Action.Push
                title="Open Run"
                icon={Icon.Eye}
                target={<RunResultView run={r} outputs={[]} prefs={prefs} />}
              />
              <Action.CopyToClipboard title="Copy Report" content={runReport(r)} />
              <Action.CopyToClipboard
                title="Copy Report as JSON"
                content={JSON.stringify(r, null, 2)}
                shortcut={{ modifiers: ["cmd", "shift"], key: "j" }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
