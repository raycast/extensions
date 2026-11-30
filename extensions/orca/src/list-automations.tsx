import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  getPreferenceValues,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { useRef } from "react";

import {
  AutomationDetailView,
  automationMarkdown,
  runAutomationNow,
  runStatusColor,
} from "./automation-detail.tsx";
import {
  Automation,
  groupAutomationsByStatus,
  parseAutomationList,
} from "./automations.ts";
import { openOrcaAndClose } from "./open-orca.ts";
import { SLOW_CALL, callOrca } from "./orca.ts";
import { shortenHomePath } from "./paths.ts";
import { formatSince, formatUntil } from "./time.ts";

const TOGGLE_DETAIL_SHORTCUT: Keyboard.Shortcut = {
  modifiers: ["cmd"],
  key: "d",
};
const RUN_NOW_SHORTCUT: Keyboard.Shortcut = {
  modifiers: ["cmd", "shift"],
  key: "r",
};

async function loadAutomations(orcaPath: string): Promise<Automation[]> {
  return parseAutomationList(
    await callOrca<unknown>(
      orcaPath,
      ["automations", "list", "--json"],
      SLOW_CALL,
    ),
  );
}

type AutomationItemProps = {
  orcaPath: string;
  automation: Automation;
  showingDetail: boolean;
  onToggleDetail: () => void;
  onRefresh: () => void;
};

function AutomationItem({
  orcaPath,
  automation,
  showingDetail,
  onToggleDetail,
  onRefresh,
}: AutomationItemProps) {
  const { push } = useNavigation();
  const isRunningRef = useRef(false);
  const nowMs = Date.now();

  const subtitle = [automation.targetLabel, automation.scheduleLabel]
    .filter(Boolean)
    .join(" · ");
  const nextRun =
    automation.enabled && automation.nextRunAt !== null
      ? formatUntil(automation.nextRunAt, nowMs)
      : null;
  const lastRun =
    automation.lastRunAt !== null
      ? formatSince(automation.lastRunAt, nowMs)
      : null;

  const accessories: List.Item.Accessory[] = showingDetail
    ? []
    : [
        ...(automation.lastRunStatus
          ? [
              {
                tag: {
                  value: automation.lastRunStatus,
                  color: runStatusColor(automation.lastRunStatus),
                },
              },
            ]
          : []),
        ...(automation.agentId ? [{ tag: automation.agentId }] : []),
        ...(nextRun ? [{ text: nextRun }] : []),
      ];

  // A second press while a run is being started would start another one.
  const handleRunNow = async () => {
    if (isRunningRef.current) return;
    isRunningRef.current = true;
    try {
      if (await runAutomationNow(orcaPath, automation)) onRefresh();
    } finally {
      isRunningRef.current = false;
    }
  };

  return (
    <List.Item
      id={automation.id}
      title={automation.name}
      subtitle={showingDetail ? undefined : subtitle}
      icon={
        automation.enabled
          ? { source: Icon.Clock, tintColor: Color.Blue }
          : { source: Icon.Pause, tintColor: Color.SecondaryText }
      }
      keywords={[
        automation.targetLabel ?? "",
        automation.targetPath ?? "",
        automation.agentId,
        automation.model ?? "",
        automation.scheduleLabel,
        automation.rrule ?? "",
      ].filter((keyword) => keyword !== "")}
      accessories={accessories}
      detail={
        <List.Item.Detail
          markdown={automationMarkdown(automation)}
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.Label
                title="Status"
                text={automation.enabled ? "Enabled" : "Disabled"}
              />
              <List.Item.Detail.Metadata.Label
                title="Schedule"
                text={automation.scheduleLabel}
              />
              {nextRun && (
                <List.Item.Detail.Metadata.Label
                  title="Next Run"
                  text={nextRun}
                />
              )}
              {lastRun && (
                <List.Item.Detail.Metadata.Label
                  title="Last Run"
                  text={
                    automation.lastRunStatus
                      ? `${automation.lastRunStatus} · ${lastRun}`
                      : lastRun
                  }
                />
              )}
              {automation.targetLabel && (
                <List.Item.Detail.Metadata.Label
                  title="Target"
                  text={automation.targetLabel}
                />
              )}
              {automation.targetPath && (
                <List.Item.Detail.Metadata.Label
                  title="Path"
                  text={shortenHomePath(automation.targetPath)}
                />
              )}
              {automation.agentId && (
                <List.Item.Detail.Metadata.Label
                  title="Agent"
                  text={automation.agentId}
                />
              )}
              {automation.model && (
                <List.Item.Detail.Metadata.Label
                  title="Model"
                  text={automation.model}
                />
              )}
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          <Action
            title="Inspect Automation"
            icon={Icon.Eye}
            onAction={() =>
              push(
                <AutomationDetailView
                  automation={automation}
                  onDidRun={onRefresh}
                />,
              )
            }
          />
          {/* Deuxième position = ⌘↵ : réservée à une action sans effet de bord. */}
          <Action
            title={showingDetail ? "Hide Details" : "Show Details"}
            icon={Icon.Sidebar}
            shortcut={TOGGLE_DETAIL_SHORTCUT}
            onAction={onToggleDetail}
          />
          <Action
            title="Run Now"
            icon={Icon.Play}
            shortcut={RUN_NOW_SHORTCUT}
            onAction={handleRunNow}
          />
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
            onAction={onRefresh}
          />
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const { orcaPath } = getPreferenceValues<Preferences.ListAutomations>();
  const {
    data: automations,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(loadAutomations, [orcaPath], {
    failureToastOptions: { title: "Could not list automations" },
  });

  const [showingDetail, setShowingDetail] = useCachedState(
    "automationsShowingDetail",
    false,
  );
  const toggleDetail = () => setShowingDetail((current) => !current);

  return (
    <List
      isLoading={isLoading && automations === undefined}
      isShowingDetail={showingDetail}
      searchBarPlaceholder="Search automations"
    >
      {error && automations === undefined ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not reach Orca"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ) : automations !== undefined && automations.length === 0 ? (
        <List.EmptyView
          icon={Icon.Clock}
          title="No automations"
          description="Create an automation in Orca to see it here."
          actions={
            <ActionPanel>
              <Action
                title="Open Orca"
                icon={Icon.AppWindow}
                onAction={openOrcaAndClose}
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
      ) : null}
      {groupAutomationsByStatus(automations ?? []).map((group) => (
        <List.Section key={group.section} title={group.title}>
          {group.automations.map((automation) => (
            <AutomationItem
              key={automation.id}
              orcaPath={orcaPath}
              automation={automation}
              showingDetail={showingDetail}
              onToggleDetail={toggleDetail}
              onRefresh={revalidate}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
