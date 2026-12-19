import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Icon,
  Keyboard,
  Toast,
  getPreferenceValues,
  showToast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef } from "react";

import {
  Automation,
  parseAutomationList,
  parseAutomationShow,
} from "./automations.ts";
import { SLOW_CALL, callOrca } from "./orca.ts";
import { shortenHomePath } from "./paths.ts";
import { formatDateTime, formatSince, formatUntil } from "./time.ts";

type Props = {
  automation: Automation;
  onDidRun?: () => void;
};

/** The tint of a run status, following the lifecycle values Orca reports. */
export function runStatusColor(status: string): Color {
  switch (status) {
    case "completed":
      return Color.Green;
    case "failed":
    case "error":
      return Color.Red;
    case "running":
    case "queued":
    case "dispatching":
      return Color.Blue;
    default:
      return Color.SecondaryText;
  }
}

/** Starts a run now with `orca automations run`. Orca is left where it is: no focus is taken. */
export async function runAutomationNow(
  orcaPath: string,
  automation: Automation,
): Promise<boolean> {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Starting Automation…",
    message: automation.name,
  });
  try {
    await callOrca(
      orcaPath,
      ["automations", "run", automation.id, "--json"],
      SLOW_CALL,
    );
    toast.style = Toast.Style.Success;
    toast.title = "Automation Started";
    toast.message = automation.name;
    return true;
  } catch (error) {
    await showFailureToast(error, { title: "Could not run the automation" });
    return false;
  }
}

async function loadAutomation(
  orcaPath: string,
  automation: Automation,
): Promise<Automation> {
  const [result, listResult] = await Promise.all([
    callOrca<unknown>(
      orcaPath,
      ["automations", "show", automation.id, "--json"],
      SLOW_CALL,
    ),
    callOrca<unknown>(orcaPath, ["automations", "list", "--json"], SLOW_CALL),
  ]);
  // `show` does not repeat the last run, so it is read from the list on every
  // load: otherwise a Refresh after Run Now would keep the status it opened with.
  const listed =
    parseAutomationList(listResult).find((item) => item.id === automation.id) ??
    automation;
  const parsed = parseAutomationShow(result, {
    lastRunStatus: listed.lastRunStatus,
    lastRunAt: listed.lastRunAt,
  });
  return parsed ?? automation;
}

export function automationMarkdown(automation: Automation): string {
  const sections: string[] = [];
  if (automation.prompt.trim()) {
    sections.push(`**Prompt**\n\n${automation.prompt}`);
  } else {
    sections.push("*No prompt configured.*");
  }
  if (automation.precheck) {
    sections.push(`**Precheck**\n\n\`\`\`sh\n${automation.precheck}\n\`\`\``);
  }
  return sections.join("\n\n---\n\n");
}

function formatNextRun(automation: Automation, nowMs: number): string | null {
  if (!automation.enabled || automation.nextRunAt === null) return null;
  return `${formatUntil(automation.nextRunAt, nowMs)} (${formatDateTime(automation.nextRunAt, automation.timezone)})`;
}

function formatLastRun(automation: Automation, nowMs: number): string | null {
  if (automation.lastRunAt === null && automation.lastRunStatus === null) {
    return null;
  }
  const parts: string[] = [];
  if (automation.lastRunStatus) parts.push(automation.lastRunStatus);
  if (automation.lastRunAt !== null) {
    parts.push(
      `${formatSince(automation.lastRunAt, nowMs)} (${formatDateTime(automation.lastRunAt, automation.timezone)})`,
    );
  }
  return parts.join(" · ");
}

export function AutomationDetailView({ automation: initial, onDidRun }: Props) {
  const { orcaPath } = getPreferenceValues<Preferences>();
  const isRunningRef = useRef(false);
  const { data, isLoading, revalidate } = usePromise(
    loadAutomation,
    [orcaPath, initial],
    { failureToastOptions: { title: "Could not load the automation" } },
  );

  const automation = data ?? initial;
  const nowMs = Date.now();
  const nextRun = formatNextRun(automation, nowMs);
  const lastRun = formatLastRun(automation, nowMs);
  const scheduleText = automation.timezone
    ? `${automation.scheduleLabel} (${automation.timezone})`
    : automation.scheduleLabel;

  const handleRunNow = async () => {
    if (isRunningRef.current) return;
    isRunningRef.current = true;
    try {
      if (await runAutomationNow(orcaPath, automation)) {
        onDidRun?.();
        revalidate();
      }
    } finally {
      isRunningRef.current = false;
    }
  };

  return (
    <Detail
      navigationTitle={automation.name}
      isLoading={isLoading}
      markdown={automationMarkdown(automation)}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item
              text={automation.enabled ? "Enabled" : "Disabled"}
              color={automation.enabled ? Color.Green : Color.SecondaryText}
            />
            {automation.lastRunStatus && (
              <Detail.Metadata.TagList.Item
                text={`Last: ${automation.lastRunStatus}`}
                color={runStatusColor(automation.lastRunStatus)}
              />
            )}
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="Schedule" text={scheduleText} />
          {nextRun && <Detail.Metadata.Label title="Next Run" text={nextRun} />}
          {lastRun && <Detail.Metadata.Label title="Last Run" text={lastRun} />}
          <Detail.Metadata.Separator />
          {automation.targetLabel && (
            <Detail.Metadata.Label
              title="Target"
              text={automation.targetLabel}
            />
          )}
          {automation.targetPath && (
            <Detail.Metadata.Label
              title="Path"
              text={shortenHomePath(automation.targetPath)}
            />
          )}
          {automation.agentId && (
            <Detail.Metadata.Label title="Agent" text={automation.agentId} />
          )}
          {automation.model && (
            <Detail.Metadata.Label title="Model" text={automation.model} />
          )}
          {automation.effort && (
            <Detail.Metadata.Label title="Effort" text={automation.effort} />
          )}
          {automation.surface && (
            <Detail.Metadata.Label title="Surface" text={automation.surface} />
          )}
          {automation.workspaceMode && (
            <Detail.Metadata.Label
              title="Session"
              text={`${automation.workspaceMode} · ${automation.reuseSession ? "reuse" : "fresh"}`}
            />
          )}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Automation ID" text={automation.id} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action title="Run Now" icon={Icon.Play} onAction={handleRunNow} />
          {automation.prompt.trim() !== "" && (
            <Action.CopyToClipboard
              title="Copy Prompt"
              content={automation.prompt}
            />
          )}
          <Action.CopyToClipboard
            title="Copy Automation ID"
            content={automation.id}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    />
  );
}
