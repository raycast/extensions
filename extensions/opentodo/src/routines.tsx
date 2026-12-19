import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { formatErrorMessage, isOpenTodoApiError } from "./api/errors";
import { scopePrefix } from "./lib/cache";
import { getExtensionPreferences, getOpenTodoClient } from "./api/instance";
import type { RoutineProposal, RoutineRule, RoutineRun } from "./api/types";
import { WorkspaceFeatureDisabledView } from "./components/WorkspaceFeatureDisabledView";
import { WorkspaceSwitcherAction } from "./components/WorkspaceSwitcherAction";
import { useOpenTodoData } from "./hooks/useOpenTodoData";
import { useActiveWorkspace } from "./hooks/useWorkspace";
import { formatRelativeTimestamp } from "./lib/dates";
import { safeText } from "./lib/e2ee";
import { getRoutineWebUrl } from "./lib/urls";
import { isWorkspaceFeatureEnabled } from "./lib/workspaces";

async function safeRoutineCall<T>(
  fn: () => Promise<T>,
  fallback: T,
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (
      isOpenTodoApiError(err) &&
      (err.isTokenRestricted() || err.isInsufficientScope() || err.isNotFound())
    ) {
      return fallback;
    }
    throw err;
  }
}

export default function RoutinesCommand() {
  const prefs = getExtensionPreferences();
  const [tab, setTab] = useState<"rules" | "proposals" | "runs">("rules");

  const {
    data: coreData,
    isLoading: coreLoading,
    revalidate: revalidateCore,
    partitioner,
  } = useOpenTodoData();
  const {
    data: routinesData,
    isLoading: routinesLoading,
    error,
    revalidate: revalidateRoutines,
  } = useCachedPromise(
    async (scope: string) => {
      const client = getOpenTodoClient(scope);
      const [rules, proposals, runs] = await Promise.all([
        safeRoutineCall(() => client.listRules(), [] as RoutineRule[]),
        safeRoutineCall(() => client.listProposals(), [] as RoutineProposal[]),
        safeRoutineCall(() => client.listAllRuleRuns(30), [] as RoutineRun[]),
      ]);
      return { rules, proposals, runs };
    },
    [scopePrefix()],
  );

  const workspaces = coreData?.workspaces ?? [];
  const wsState = useActiveWorkspace(workspaces, { allowAll: false });
  const activeWs = wsState.activeWorkspace;
  const activeWsId = activeWs?.id ?? partitioner?.defaultWorkspaceId ?? "";
  const routinesEnabled = isWorkspaceFeatureEnabled(activeWs, "routines");

  const wsRules = useMemo(() => {
    const all = (routinesData?.rules ?? []).filter((r) => !r.deleted_at);
    return partitioner ? partitioner.filterRules(all, activeWsId) : all;
  }, [routinesData?.rules, partitioner, activeWsId]);

  const allowedRuleIds = useMemo(
    () => new Set(wsRules.map((r) => r.id)),
    [wsRules],
  );
  const proposals = useMemo(
    () =>
      (routinesData?.proposals ?? []).filter((p) =>
        allowedRuleIds.has(p.rule_id),
      ),
    [routinesData?.proposals, allowedRuleIds],
  );
  const runs = useMemo(
    () =>
      (routinesData?.runs ?? []).filter((r) => allowedRuleIds.has(r.rule_id)),
    [routinesData?.runs, allowedRuleIds],
  );

  const refreshAll = async () => {
    await Promise.all([revalidateCore(), revalidateRoutines()]);
  };

  return (
    <List
      isLoading={
        (coreLoading && !coreData) || (routinesLoading && !routinesData)
      }
      searchBarPlaceholder="Run routines, review AI proposals, or undo recent runs…"
      searchBarAccessory={
        <List.Dropdown
          tooltip="View"
          value={tab}
          onChange={(v) => setTab(v as typeof tab)}
        >
          <List.Dropdown.Item
            title={`Routines (${wsRules.length})`}
            value="rules"
            icon={Icon.Wand}
          />
          <List.Dropdown.Item
            title={`AI Proposals (${proposals.length})`}
            value="proposals"
            icon={Icon.Stars}
          />
          <List.Dropdown.Item
            title={`Recent Runs (${runs.length})`}
            value="runs"
            icon={Icon.Clock}
          />
        </List.Dropdown>
      }
    >
      {error && !routinesData ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could not load routines"
          description={formatErrorMessage(error)}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={refreshAll}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      ) : activeWs && !routinesEnabled ? (
        <WorkspaceFeatureDisabledView
          workspace={activeWs}
          workspaces={workspaces}
          feature="routines"
          onSelectWorkspace={wsState.setActiveWorkspace}
          onFeatureEnabled={refreshAll}
        />
      ) : tab === "rules" ? (
        wsRules.length === 0 ? (
          <List.EmptyView
            icon={Icon.Wand}
            title="No routines in this workspace"
            description="Create routines in OpenTodo Web to automate tasks, notes, habits, and AI summaries."
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Create Routine in OpenTodo Web"
                  url={getRoutineWebUrl(prefs.serverUrl)}
                />
                <WorkspaceSwitcherAction
                  workspaces={workspaces}
                  selectedId={wsState.selectedId}
                  onSelect={wsState.setActiveWorkspace}
                />
              </ActionPanel>
            }
          />
        ) : (
          wsRules.map((rule) => {
            const scopeTag = rule.project_id
              ? "Shared Project"
              : rule.workspace_id
                ? (activeWs?.name ?? "Workspace")
                : "Every Workspace";

            return (
              <List.Item
                key={rule.id}
                title={safeText(rule.name, "Untitled Routine")}
                subtitle={
                  rule.trigger?.kind
                    ? `Trigger: ${rule.trigger.kind}`
                    : undefined
                }
                icon={
                  rule.enabled === false || rule.paused
                    ? { source: Icon.Pause, tintColor: Color.SecondaryText }
                    : { source: Icon.Wand, tintColor: Color.Purple }
                }
                accessories={[
                  { tag: { value: scopeTag, color: Color.Blue } },
                  ...(rule.steps
                    ? [
                        {
                          text: `${rule.steps.length} step${rule.steps.length === 1 ? "" : "s"}`,
                        },
                      ]
                    : []),
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      title="Run Routine Now"
                      icon={Icon.Play}
                      onAction={async () => {
                        const toast = await showToast({
                          style: Toast.Style.Animated,
                          title: `Running "${safeText(rule.name)}"…`,
                        });
                        try {
                          const run = await getOpenTodoClient().runRule(
                            rule.id,
                          );
                          toast.style = Toast.Style.Success;
                          toast.title = `Routine finished: ${safeText(rule.name)}`;
                          toast.message = run.summary || run.outcome;
                          await refreshAll();
                        } catch (err) {
                          toast.style = Toast.Style.Failure;
                          toast.title = "Routine run failed";
                          toast.message = formatErrorMessage(err);
                        }
                      }}
                    />
                    <Action
                      title="Dry-Run Test Routine"
                      icon={Icon.Bug}
                      onAction={async () => {
                        try {
                          await getOpenTodoClient().testRule(rule.id);
                          await showToast({
                            style: Toast.Style.Success,
                            title: `Dry-run succeeded: ${safeText(rule.name)}`,
                          });
                        } catch (err) {
                          await showFailureToast(err, {
                            title: "Dry-run failed",
                          });
                        }
                      }}
                    />
                    <WorkspaceSwitcherAction
                      workspaces={workspaces}
                      selectedId={wsState.selectedId}
                      onSelect={wsState.setActiveWorkspace}
                    />
                    <Action.OpenInBrowser
                      title="Edit Routine in OpenTodo Web"
                      url={getRoutineWebUrl(prefs.serverUrl, rule.id)}
                      shortcut={Keyboard.Shortcut.Common.Open}
                    />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={refreshAll}
                    />
                  </ActionPanel>
                }
              />
            );
          })
        )
      ) : tab === "proposals" ? (
        proposals.length === 0 ? (
          <List.EmptyView
            icon={Icon.Stars}
            title="No pending AI proposals"
            description="AI routine outputs awaiting approval appear here."
          />
        ) : (
          proposals.map((p) => (
            <List.Item
              key={p.id}
              title={safeText(p.summary || p.rule_name, "AI Proposal")}
              subtitle={p.text ? safeText(p.text).slice(0, 80) : undefined}
              icon={{ source: Icon.Stars, tintColor: Color.Purple }}
              accessories={[{ text: formatRelativeTimestamp(p.created_at) }]}
              actions={
                <ActionPanel>
                  <Action
                    title="Apply Proposal"
                    icon={Icon.CheckCircle}
                    onAction={async () => {
                      try {
                        await getOpenTodoClient().applyProposal(p.id);
                        await showToast({
                          style: Toast.Style.Success,
                          title: "Proposal applied",
                        });
                        await refreshAll();
                      } catch (err) {
                        await showFailureToast(err, {
                          title: "Failed to apply proposal",
                        });
                      }
                    }}
                  />
                  <Action
                    title="Dismiss Proposal"
                    style={Action.Style.Destructive}
                    icon={Icon.Trash}
                    onAction={async () => {
                      if (
                        !(await confirmAlert({
                          title: "Dismiss AI Proposal?",
                          message:
                            "This discards the pending proposal and cannot be undone.",
                          primaryAction: {
                            title: "Dismiss",
                            style: Alert.ActionStyle.Destructive,
                          },
                        }))
                      ) {
                        return;
                      }
                      try {
                        await getOpenTodoClient().dismissProposal(p.id);
                        await showToast({
                          style: Toast.Style.Success,
                          title: "Proposal dismissed",
                        });
                        await refreshAll();
                      } catch (err) {
                        await showFailureToast(err, {
                          title: "Failed to dismiss proposal",
                        });
                      }
                    }}
                  />
                </ActionPanel>
              }
            />
          ))
        )
      ) : runs.length === 0 ? (
        <List.EmptyView icon={Icon.Clock} title="No recent routine runs" />
      ) : (
        runs.map((run) => (
          <List.Item
            key={run.id}
            title={safeText(run.rule_name || run.rule_id, "Routine Run")}
            subtitle={run.summary ? safeText(run.summary) : run.outcome}
            icon={
              run.undone_at
                ? {
                    source: Icon.ArrowCounterClockwise,
                    tintColor: Color.SecondaryText,
                  }
                : run.outcome === "failed"
                  ? { source: Icon.XMarkCircle, tintColor: Color.Red }
                  : { source: Icon.CheckCircle, tintColor: Color.Green }
            }
            accessories={[
              ...(run.undone_at ? [{ tag: "Undone" }] : []),
              {
                text: formatRelativeTimestamp(
                  run.finished_at ?? run.started_at,
                ),
              },
            ]}
            actions={
              <ActionPanel>
                {!run.undone_at && (
                  <Action
                    title="Undo Routine Run"
                    icon={Icon.ArrowCounterClockwise}
                    onAction={async () => {
                      try {
                        await getOpenTodoClient().undoRuleRun(
                          run.rule_id,
                          run.id,
                        );
                        await showToast({
                          style: Toast.Style.Success,
                          title: "Routine run undone",
                        });
                        await refreshAll();
                      } catch (err) {
                        await showFailureToast(err, { title: "Undo failed" });
                      }
                    }}
                  />
                )}
                <Action.OpenInBrowser
                  title="Open Runs in OpenTodo Web"
                  url={`${getRoutineWebUrl(prefs.serverUrl)}/runs`}
                />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={refreshAll}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
