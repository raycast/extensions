import { Action, ActionPanel, Alert, Color, Detail, Icon, confirmAlert, getPreferenceValues } from "@raycast/api";
import { useEffect, useState } from "react";
import { cancel, logFile, Run, Status, status, tail } from "./run";

export const STATUS: Record<Status, { title: string; icon: { source: Icon; tintColor: Color } }> = {
  running: { title: "Running", icon: { source: Icon.CircleProgress50, tintColor: Color.Blue } },
  ok: { title: "Succeeded", icon: { source: Icon.CheckCircle, tintColor: Color.Green } },
  failed: { title: "Failed", icon: { source: Icon.XMarkCircle, tintColor: Color.Red } },
  aborted: { title: "Aborted", icon: { source: Icon.MinusCircle, tintColor: Color.Orange } },
};

export function RunView({ dir, run }: { dir: string; run: Run }) {
  const read = () => ({ state: status(dir, run), log: tail(logFile(dir, run.id)) });
  const [{ state, log }, setView] = useState(read);

  useEffect(() => {
    if (state !== "running") return;
    const timer = setInterval(() => setView(read()), 1000);
    return () => clearInterval(timer);
  }, [state]);

  // Latest output first: Detail cannot scroll to the end, so show the last lines at the top
  const lines = log.trimEnd().split("\n");
  const latest = lines.slice(-18).join("\n");
  const markdown = [
    `## ${STATUS[state].title}`,
    `~~~\n${run.command}\n~~~`,
    `~~~\n${latest || "Waiting for output…"}\n~~~`,
    lines.length > 18 ? `---\n### Full log\n~~~\n${lines.join("\n")}\n~~~` : "",
  ].join("\n\n");

  return (
    <Detail
      isLoading={state === "running"}
      navigationTitle={`${STATUS[state].title}: ${run.command}`}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.Open
            title="Open Log"
            icon={Icon.Document}
            target={logFile(dir, run.id)}
            application={getPreferenceValues<Preferences>().editor}
          />
          <Action.CopyToClipboard icon={Icon.Clipboard} title="Copy Log" content={log} />
          {state === "running" && (
            <Action
              title="Cancel Run"
              icon={Icon.Stop}
              style={Action.Style.Destructive}
              shortcut={{ modifiers: ["ctrl"], key: "c" }}
              onAction={async () => {
                const ok = await confirmAlert({
                  title: "Cancel this run?",
                  message: "Cancelling mid-run can leave servers half-configured.",
                  primaryAction: { title: "Cancel Run", style: Alert.ActionStyle.Destructive },
                  dismissAction: { title: "Keep Running" },
                });
                if (ok && status(dir, run) === "running") cancel(run);
              }}
            />
          )}
        </ActionPanel>
      }
    />
  );
}
