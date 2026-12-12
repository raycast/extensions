import { Action, ActionPanel, Color, Detail, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { ErrorEmptyView, runUniGetAction } from "./components/ErrorEmptyView";
import { readCachedEntry, useCachedQuery } from "./lib/cache";
import {
  cancelOperation,
  fetchOperation,
  fetchOperationOutput,
  fetchOperationsSnapshot,
  forgetOperation,
  getConfigFingerprint,
  ignorePackageUpdates,
  openUniGetUIWindow,
  readClientConfig,
  reorderOperation,
  retryOperation,
} from "./lib/client";
import {
  buildKeyValueTable,
  buildSafeCodeBlock,
  escapeMarkdownText,
  formatActionLabel,
  formatConnectionBadge,
  formatManagerLabel,
  formatOperationSubtitle,
  formatOperationTitle,
  getManagerColor,
  getOperationStatusVisual,
  modShortcut,
  formatTimestamp,
} from "./lib/format";
import type { OperationHistoryEntry, OperationInfo, OperationsSnapshot } from "./lib/types";

type OperationsFilter = "all" | "active" | "history";

function isOperationActive(status: string | undefined): boolean {
  const normalized = (status ?? "").trim().toLowerCase();
  return normalized === "running" || normalized === "inqueue" || normalized === "queued";
}

function formatRetryTitle(mode: string): string {
  switch (mode.toLowerCase()) {
    case "retry":
      return "Retry Operation";
    case "retry-as-admin":
      return "Retry as Administrator";
    case "retry-no-hash-check":
      return "Retry Without Hash Check";
    case "retry-interactive":
      return "Retry Interactively";
    default:
      return `Retry (${formatActionLabel(mode)})`;
  }
}

function formatQueueActionTitle(action: string): string {
  switch (action.toLowerCase()) {
    case "move-up":
    case "up":
      return "Move Earlier in Queue";
    case "move-down":
    case "down":
      return "Move Later in Queue";
    case "move-to-front":
    case "front":
    case "top":
      return "Move to Front of Queue";
    case "move-to-back":
    case "back":
    case "bottom":
      return "Move to Back of Queue";
    default:
      return formatActionLabel(action);
  }
}

function OperationOutputView({ op: initialOp, onMutated }: { op: OperationInfo; onMutated: () => void }) {
  const abortable = useRef<AbortController | undefined>(undefined);
  const { data, error, isLoading, revalidate } = usePromise(
    async (id: string) => {
      const signal = abortable.current?.signal;
      const [output, liveOp] = await Promise.all([
        fetchOperationOutput(id, 250, signal),
        fetchOperation(id, signal).catch((err: unknown) => {
          if (err instanceof Error && err.name === "AbortError") throw err;
          return null;
        }),
      ]);
      return { output, liveOp };
    },
    [initialOp.id],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load Operation Output",
      },
    },
  );

  const op = data?.liveOp ?? initialOp;
  const isActive = isOperationActive(op.status);
  const wasActiveRef = useRef(isActive);

  useEffect(() => {
    if (wasActiveRef.current && !isActive) {
      onMutated();
    }
    wasActiveRef.current = isActive;
  }, [isActive, onMutated]);

  useEffect(() => {
    if (!isActive) return;
    const timer = setInterval(() => {
      revalidate();
    }, 2500);
    return () => clearInterval(timer);
  }, [isActive, revalidate]);

  const outputResult = data?.output;
  const outputText = useMemo(() => {
    if (!outputResult?.output || outputResult.output.length === 0) return "";
    return outputResult.output.map((line) => line.text).join("\n");
  }, [outputResult]);

  const statusVisual = getOperationStatusVisual(op.status);

  const displayTitle = formatOperationTitle(op);

  const markdown = useMemo(() => {
    const parts: string[] = [`# ${escapeMarkdownText(displayTitle)}`];
    if (op.updateRefusedByPublisher) {
      parts.push(
        "> **Publisher Refused Update:** This package manager refused the update because the publisher requires another update channel. Ignore updates for this package to stop offering it.",
      );
    }
    if (op.systemRestartRequired) {
      parts.push("> **Restart Required:** This operation completed, but a machine restart is required.");
    }
    if (error && !outputResult) {
      parts.push(`Could not load operation output: ${escapeMarkdownText(error.message)}`);
    } else if (outputText) {
      parts.push(buildSafeCodeBlock(outputText, "text"));
    } else if (!isLoading) {
      parts.push("_No console output recorded yet for this operation._");
    }
    return parts.join("\n\n");
  }, [displayTitle, op, error, outputResult, outputText, isLoading]);

  const handleRetry = async (mode: string) => {
    await runUniGetAction({
      loadingTitle: `Queuing ${formatRetryTitle(mode).toLowerCase()}...`,
      successTitle: "Retry Queued",
      failureTitle: "Failed to Retry Operation",
      action: () => retryOperation(op.id, mode),
      onSuccess: () => {
        revalidate();
        onMutated();
      },
    });
  };

  const handleCancel = async () => {
    await runUniGetAction({
      loadingTitle: "Canceling operation...",
      successTitle: "Operation Canceled",
      failureTitle: "Failed to Cancel Operation",
      confirm: {
        title: `Cancel "${op.title || op.id}"?`,
        message: "Stop this active UniGetUI package operation.",
        primaryTitle: "Cancel Operation",
        destructive: true,
      },
      action: () => cancelOperation(op.id),
      onSuccess: () => {
        revalidate();
        onMutated();
      },
    });
  };

  const handleForget = async () => {
    await runUniGetAction({
      loadingTitle: "Removing operation from queue...",
      successTitle: "Operation Forgotten",
      failureTitle: "Failed to Forget Operation",
      action: () => forgetOperation(op.id),
      onSuccess: () => onMutated(),
    });
  };

  return (
    <Detail
      navigationTitle={displayTitle}
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item text={statusVisual.label} color={statusVisual.color} />
            {op.managerName && (
              <Detail.Metadata.TagList.Item
                text={formatManagerLabel(op.managerName)}
                color={getManagerColor(op.managerName)}
              />
            )}
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="Operation ID" text={op.id} />
          <Detail.Metadata.Label title="Kind" text={formatActionLabel(op.kind || "operation")} />
          {op.package && <Detail.Metadata.Label title="Package" text={`${op.package.name} (${op.package.id})`} />}
          {op.queuePosition !== null && <Detail.Metadata.Label title="Queue Position" text={`#${op.queuePosition}`} />}
          <Detail.Metadata.Label title="Output Lines" text={`${outputResult?.lineCount ?? op.outputLineCount}`} />
          {op.systemRestartRequired && <Detail.Metadata.Label title="Restart Required" text="Yes" />}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.CopyToClipboard title="Copy Output Log" content={outputText || op.liveLine || op.id} />
            <Action
              title="Refresh Output"
              icon={Icon.ArrowClockwise}
              shortcut={modShortcut([], "r")}
              onAction={revalidate}
            />
            <Action.CopyToClipboard title="Copy Operation ID" content={op.id} />
          </ActionPanel.Section>
          {(op.availableRetryModes.length > 0 || op.canForget) && (
            <ActionPanel.Section title="Controls">
              {op.availableRetryModes.map((mode) => (
                <Action
                  key={mode}
                  title={formatRetryTitle(mode)}
                  icon={Icon.ArrowClockwise}
                  onAction={() => handleRetry(mode)}
                />
              ))}
              {op.canForget && <Action title="Forget Operation" icon={Icon.Eraser} onAction={handleForget} />}
            </ActionPanel.Section>
          )}
          {op.canCancel && (
            <ActionPanel.Section title="Danger Zone">
              <Action
                title="Cancel Operation"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                onAction={handleCancel}
              />
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    />
  );
}

function HistoryDetailView({ entry }: { entry: OperationHistoryEntry }) {
  const statusVisual = getOperationStatusVisual(entry.status);
  const rows: [string, string][] = [
    ["Kind", formatActionLabel(entry.kind || "operation")],
    ["Package", entry.packageName || entry.packageId || "N/A"],
    ["Package ID", entry.packageId || "N/A"],
    ["Manager", entry.managerName ? formatManagerLabel(entry.managerName) : "N/A"],
    ["Source", entry.sourceName || "N/A"],
    [
      "Version Change",
      entry.versionBefore && entry.versionAfter
        ? `${entry.versionBefore} → ${entry.versionAfter}`
        : entry.versionAfter || entry.versionBefore || "N/A",
    ],
    ["Status", statusVisual.label],
    ["Exit Code", entry.exitCode !== null && entry.exitCode !== undefined ? String(entry.exitCode) : "N/A"],
    ["Timestamp", entry.timestamp || "N/A"],
    ["Output Lines", String(entry.outputLineCount ?? 0)],
    ["Restart Required", entry.systemRestartRequired ? "Yes" : "No"],
  ];

  const sections = [
    `# ${escapeMarkdownText(entry.packageName || entry.packageId || entry.kind)}`,
    buildKeyValueTable(rows),
  ];
  if (entry.failureSummary) {
    sections.push(`## Failure Summary\n\n${buildSafeCodeBlock(entry.failureSummary, "text")}`);
  }
  if (entry.content) {
    sections.push(`## Summary\n\n${buildSafeCodeBlock(entry.content, "text")}`);
  }

  return (
    <Detail
      navigationTitle={entry.packageName || entry.packageId || "History Entry"}
      markdown={sections.join("\n\n")}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Summary" content={entry.content || entry.packageId || entry.id} />
          {entry.packageId && (
            <Action.CopyToClipboard
              title="Copy Package ID"
              content={entry.packageId}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          )}
        </ActionPanel>
      }
    />
  );
}

export default function OperationsCommand() {
  const configFingerprint = getConfigFingerprint(readClientConfig());
  const cacheKey = `operations:${configFingerprint}`;
  const [filter, setFilter] = useState<OperationsFilter>("all");

  const { data, error, isLoading, isStale, revalidate } = useCachedQuery({
    cacheKey,
    fetcher: async (signal) => {
      const snapshot = await fetchOperationsSnapshot(signal);
      if (snapshot.historyError) {
        const cached = readCachedEntry<OperationsSnapshot>(cacheKey);
        if (cached && cached.data.history.length > 0) {
          return { ...snapshot, history: cached.data.history };
        }
      }
      return snapshot;
    },
    failureToastTitle: "Failed to Load Operations",
  });

  const operations = useMemo(() => data?.operations ?? [], [data?.operations]);
  const history = useMemo(() => data?.history ?? [], [data?.history]);
  const historyError = data?.historyError ?? null;
  const showActive = filter === "all" || filter === "active";
  const showHistory = filter === "all" || filter === "history";
  const hasActiveOperations = useMemo(() => operations.some((op) => isOperationActive(op.status)), [operations]);

  useEffect(() => {
    if (!hasActiveOperations) return;
    const timer = setInterval(() => {
      revalidate();
    }, 3000);
    return () => clearInterval(timer);
  }, [hasActiveOperations, revalidate]);

  const visibleCount =
    (showActive ? operations.length : 0) + (showHistory ? history.length + (historyError ? 1 : 0) : 0);

  const sectionSubtitle = useMemo(() => {
    const parts: string[] = [];
    if (data?.connection) parts.push(formatConnectionBadge(data.connection));
    if (isStale) parts.push("Cached");
    if (data?.app?.systemRestartPending) {
      parts.push(`Restart pending (${data.app.systemRestartPendingPackages})`);
    }
    return parts.join(" · ");
  }, [data, isStale]);

  const handleRetry = async (op: OperationInfo, mode: string) => {
    await runUniGetAction({
      loadingTitle: `Queuing ${formatRetryTitle(mode).toLowerCase()}...`,
      successTitle: "Retry Queued",
      failureTitle: "Failed to Retry Operation",
      action: () => retryOperation(op.id, mode),
      onSuccess: () => revalidate(),
    });
  };

  const handleReorder = async (op: OperationInfo, action: string) => {
    await runUniGetAction({
      loadingTitle: "Reordering operation...",
      successTitle: "Queue Updated",
      failureTitle: "Failed to Reorder Operation",
      action: () => reorderOperation(op.id, action),
      onSuccess: () => revalidate(),
    });
  };

  const handleForget = async (op: OperationInfo) => {
    await runUniGetAction({
      loadingTitle: "Removing operation...",
      successTitle: "Operation Forgotten",
      failureTitle: "Failed to Forget Operation",
      action: () => forgetOperation(op.id),
      onSuccess: () => revalidate(),
    });
  };

  const handleCancel = async (op: OperationInfo) => {
    await runUniGetAction({
      loadingTitle: "Canceling operation...",
      successTitle: "Operation Canceled",
      failureTitle: "Failed to Cancel Operation",
      confirm: {
        title: `Cancel "${op.title || op.id}"?`,
        message: "Stop this active UniGetUI package operation.",
        primaryTitle: "Cancel Operation",
        destructive: true,
      },
      action: () => cancelOperation(op.id),
      onSuccess: () => revalidate(),
    });
  };

  const handleIgnoreRefused = async (op: OperationInfo) => {
    if (!op.package) return;
    const pkg = op.package;
    await runUniGetAction({
      loadingTitle: `Ignoring updates for ${pkg.name}...`,
      successTitle: "Updates Ignored",
      failureTitle: "Failed to Ignore Updates",
      confirm: {
        title: `Ignore Updates for ${pkg.name}?`,
        message: `Exclude ${pkg.id} (${formatManagerLabel(pkg.manager)}) because the publisher refused automated updates.`,
        primaryTitle: "Ignore Updates",
      },
      action: () => ignorePackageUpdates(pkg),
      onSuccess: () => revalidate(),
    });
  };

  const handleOpenHistoryInApp = async () => {
    await runUniGetAction({
      loadingTitle: "Opening UniGetUI...",
      successTitle: "Opened in UniGetUI",
      failureTitle: "Failed to Open UniGetUI",
      action: () => openUniGetUIWindow("operation-history"),
    });
  };

  const hasErrorWithoutData = Boolean(error && !data);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter active operations and operation history..."
      searchBarAccessory={
        <List.Dropdown tooltip="Filter View" value={filter} onChange={(v) => setFilter(v as OperationsFilter)}>
          <List.Dropdown.Item title={`All (${operations.length + history.length})`} value="all" />
          <List.Dropdown.Item title={`Active Queue (${operations.length})`} value="active" />
          <List.Dropdown.Item title={`History (${history.length})`} value="history" />
        </List.Dropdown>
      }
    >
      {hasErrorWithoutData && error ? (
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : filter === "history" && historyError && history.length === 0 ? (
        <ErrorEmptyView error={new Error(historyError)} onRetry={revalidate} />
      ) : visibleCount === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.Terminal}
          title="No Operations Recorded"
          description="Queued, running, and completed UniGetUI package operations will appear here."
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action
                title="Open Operation History in UniGetUI"
                icon={Icon.AppWindow}
                onAction={handleOpenHistoryInApp}
              />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {showActive && operations.length > 0 && (
            <List.Section title={`Active Operations (${operations.length})`} subtitle={sectionSubtitle}>
              {operations.map((op) => {
                const statusVisual = getOperationStatusVisual(op.status);
                const accessories: List.Item.Accessory[] = [];
                if (op.systemRestartRequired) {
                  accessories.push({
                    icon: { source: Icon.RotateClockwise, tintColor: Color.Orange },
                    tooltip: "System restart required",
                  });
                }
                if (op.queuePosition !== null) {
                  accessories.push({ text: `#${op.queuePosition}` });
                }
                if (op.managerName) {
                  accessories.push({
                    tag: {
                      value: formatManagerLabel(op.managerName),
                      color: getManagerColor(op.managerName),
                    },
                  });
                }
                accessories.push({
                  tag: { value: statusVisual.label, color: statusVisual.color },
                });

                return (
                  <List.Item
                    key={`op:${op.id}`}
                    icon={{ source: statusVisual.icon, tintColor: statusVisual.color }}
                    title={formatOperationTitle(op)}
                    subtitle={formatOperationSubtitle(op)}
                    keywords={[op.id, op.kind, op.status, op.managerName, op.package?.id ?? "", op.package?.name ?? ""]}
                    accessories={accessories}
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section title="Inspect">
                          <Action.Push
                            title="View Output Log"
                            icon={Icon.Terminal}
                            target={<OperationOutputView op={op} onMutated={revalidate} />}
                          />
                          <Action.CopyToClipboard
                            title="Copy Live Status"
                            content={op.liveLine || op.title || op.id}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                          />
                          <Action.CopyToClipboard title="Copy Operation ID" content={op.id} />
                          {op.package && <Action.CopyToClipboard title="Copy Package ID" content={op.package.id} />}
                        </ActionPanel.Section>

                        {(op.availableRetryModes.length > 0 ||
                          op.availableQueueActions.length > 0 ||
                          op.canForget ||
                          (op.updateRefusedByPublisher && op.package)) && (
                          <ActionPanel.Section title="Controls">
                            {op.availableRetryModes.map((mode) => (
                              <Action
                                key={mode}
                                title={formatRetryTitle(mode)}
                                icon={Icon.ArrowClockwise}
                                onAction={() => handleRetry(op, mode)}
                              />
                            ))}
                            {op.availableQueueActions.map((action) => (
                              <Action
                                key={action}
                                title={formatQueueActionTitle(action)}
                                icon={Icon.List}
                                onAction={() => handleReorder(op, action)}
                              />
                            ))}
                            {op.updateRefusedByPublisher && op.package && (
                              <Action
                                title="Ignore Updates for Package"
                                icon={Icon.EyeDisabled}
                                onAction={() => handleIgnoreRefused(op)}
                              />
                            )}
                            {op.canForget && (
                              <Action title="Forget Operation" icon={Icon.Eraser} onAction={() => handleForget(op)} />
                            )}
                          </ActionPanel.Section>
                        )}

                        <ActionPanel.Section>
                          <Action
                            title="Refresh"
                            icon={Icon.ArrowClockwise}
                            shortcut={modShortcut([], "r")}
                            onAction={revalidate}
                          />
                          <Action
                            title="Open Operation History in UniGetUI"
                            icon={Icon.AppWindow}
                            onAction={handleOpenHistoryInApp}
                          />
                          <Action
                            title="Open Extension Preferences"
                            icon={Icon.Gear}
                            onAction={openExtensionPreferences}
                          />
                        </ActionPanel.Section>

                        {op.canCancel && (
                          <ActionPanel.Section title="Danger Zone">
                            <Action
                              title="Cancel Operation"
                              icon={Icon.XMarkCircle}
                              style={Action.Style.Destructive}
                              onAction={() => handleCancel(op)}
                            />
                          </ActionPanel.Section>
                        )}
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          )}

          {showHistory && (history.length > 0 || historyError) && (
            <List.Section
              title={`Operation History (${history.length})`}
              subtitle={
                historyError
                  ? "Failed to refresh history"
                  : operations.length === 0 || !showActive
                    ? sectionSubtitle
                    : undefined
              }
            >
              {historyError && (
                <List.Item
                  key="hist-error"
                  icon={{ source: Icon.Warning, tintColor: Color.Red }}
                  title="Failed to Load Operation History"
                  subtitle={historyError}
                  actions={
                    <ActionPanel>
                      <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
                      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                    </ActionPanel>
                  }
                />
              )}
              {history.map((entry) => {
                const statusVisual = getOperationStatusVisual(entry.status);
                const versionText =
                  entry.versionBefore && entry.versionAfter
                    ? `${entry.versionBefore} → ${entry.versionAfter}`
                    : entry.versionAfter || entry.versionBefore || "";
                const subtitle = versionText
                  ? `${formatActionLabel(entry.kind)} · ${versionText}`
                  : entry.failureSummary || formatActionLabel(entry.kind);

                const accessories: List.Item.Accessory[] = [];
                if (entry.systemRestartRequired) {
                  accessories.push({
                    icon: { source: Icon.RotateClockwise, tintColor: Color.Orange },
                    tooltip: "System restart required",
                  });
                }
                if (entry.timestamp) {
                  accessories.push({ text: formatTimestamp(entry.timestamp) });
                }
                if (entry.managerName) {
                  accessories.push({
                    tag: {
                      value: formatManagerLabel(entry.managerName),
                      color: getManagerColor(entry.managerName),
                    },
                  });
                }
                accessories.push({
                  tag: { value: statusVisual.label, color: statusVisual.color },
                });

                return (
                  <List.Item
                    key={`hist:${entry.id}`}
                    icon={{ source: statusVisual.icon, tintColor: statusVisual.color }}
                    title={entry.packageName || entry.packageId || formatActionLabel(entry.kind)}
                    subtitle={subtitle}
                    keywords={[
                      entry.packageId,
                      entry.packageName,
                      entry.managerName,
                      entry.kind,
                      entry.status,
                      entry.content,
                    ]}
                    accessories={accessories}
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section title="Inspect">
                          <Action.Push
                            title="View History Details"
                            icon={Icon.Info}
                            target={<HistoryDetailView entry={entry} />}
                          />
                          <Action.CopyToClipboard
                            title={entry.packageId ? "Copy Package ID" : "Copy Summary"}
                            content={entry.packageId || entry.content || entry.id}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                          />
                          {entry.packageId && entry.content && (
                            <Action.CopyToClipboard title="Copy Summary" content={entry.content} />
                          )}
                        </ActionPanel.Section>

                        <ActionPanel.Section>
                          <Action
                            title="Refresh"
                            icon={Icon.ArrowClockwise}
                            shortcut={modShortcut([], "r")}
                            onAction={revalidate}
                          />
                          <Action
                            title="Open Operation History in UniGetUI"
                            icon={Icon.AppWindow}
                            onAction={handleOpenHistoryInApp}
                          />
                          <Action
                            title="Open Extension Preferences"
                            icon={Icon.Gear}
                            onAction={openExtensionPreferences}
                          />
                        </ActionPanel.Section>
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
