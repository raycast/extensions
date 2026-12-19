import { tildePath } from "../../lib/actions/paths";
import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Detail,
  Icon,
  Keyboard,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { useState } from "react";
import { rollbackRun } from "../../lib/actions/workflow-flows";
import { selectInFinder } from "../../lib/actions/organize-flows";
import { showFailure } from "../../lib/feedback";
import type { Preferences } from "../../lib/prefs";
import { runReport, type WorkflowRun } from "../../lib/workflows/history";

const STATUS_TEXT = {
  success: "Done",
  partial: "Done with skipped steps",
  failed: "Stopped at a failing step",
  cancelled: "Cancelled",
  "rolled-back": "Rolled back",
};

/** The outcome of one run: a step-by-step report, the results, and Roll Back. */
export function RunResultView({
  run: initial,
  outputs,
  prefs,
}: {
  run: WorkflowRun;
  outputs: string[];
  prefs: Preferences;
}) {
  const [run, setRun] = useState(initial);
  async function rollback() {
    const ok = await confirmAlert({
      title: `Roll back “${run.workflowName}”?`,
      message:
        "Everything this run created, moved, renamed or reformatted is put back, newest first. Items changed since are left alone. Files sent to the Trash stay there.",
      primaryAction: { title: "Roll Back", style: Alert.ActionStyle.Destructive },
    });
    if (!ok) return;
    try {
      const r = await rollbackRun(run, prefs);
      if (r.refused.length)
        await showToast({ style: Toast.Style.Failure, title: `Rolled back ${r.undone} steps`, message: r.refused[0] });
      else {
        setRun({ ...run, status: "rolled-back" });
        await showHUD(`Rolled back ${run.workflowName}`);
      }
    } catch (e) {
      await showFailure(e);
    }
  }
  const md = `${runReport(run)}\n\n${
    outputs.length
      ? `## Results\n\n${outputs
          .slice(0, 50)
          .map((p) => `- \`${tildePath(p)}\``)
          .join("\n")}${outputs.length > 50 ? `\n- …and ${outputs.length - 50} more` : ""}`
      : ""
  }`;
  return (
    <Detail
      navigationTitle={`${run.workflowName}: ${STATUS_TEXT[run.status]}`}
      markdown={md}
      actions={
        <ActionPanel>
          {outputs.length > 0 && run.status !== "rolled-back" && (
            <Action
              title="Select Results in Finder"
              icon={Icon.Finder}
              onAction={() => selectInFinder(outputs).catch(showFailure)}
            />
          )}
          {run.operationIds.length > 0 && run.status !== "rolled-back" && (
            <Action title="Roll Back This Run" icon={Icon.Undo} style={Action.Style.Destructive} onAction={rollback} />
          )}
          <Action.CopyToClipboard
            title="Copy Report"
            content={runReport(run)}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        </ActionPanel>
      }
    />
  );
}
