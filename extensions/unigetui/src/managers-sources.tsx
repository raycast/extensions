import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Form,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  useNavigation,
} from "@raycast/api";
import { FormValidation, useForm, usePromise } from "@raycast/utils";
import { useMemo, useRef, useState } from "react";
import { ErrorEmptyView, runUniGetAction } from "./components/ErrorEmptyView";
import { readCachedEntry, useCachedQuery } from "./lib/cache";
import {
  addSource,
  fetchManagerMaintenance,
  fetchManagersSourcesSnapshot,
  getConfigFingerprint,
  openUniGetUIWindow,
  readClientConfig,
  reloadManager,
  removeSource,
  runManagerMaintenanceAction,
  setManagerEnabled,
  setManagerNotifications,
} from "./lib/client";
import {
  buildKeyValueTable,
  buildMarkdownTable,
  escapeMarkdownText,
  formatActionLabel,
  formatConnectionBadge,
  formatDurationMs,
  formatManagerLabel,
  formatTimestamp,
  getManagerColor,
  getManagerHealthVisual,
  isHttpUrl,
  modShortcut,
  shortenHomePath,
} from "./lib/format";
import type {
  ManagerInfo,
  ManagerListingHealth,
  ManagerMaintenanceInfo,
  ManagersSourcesSnapshot,
  SourceInfo,
} from "./lib/types";

type ViewFilter = "all" | "managers" | "sources";

interface AddSourceValues {
  manager: string;
  name: string;
  url: string;
}

function AddSourceForm({
  managers,
  defaultManager,
  onSuccess,
}: {
  managers: ManagerInfo[];
  defaultManager?: string;
  onSuccess: () => void;
}) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);

  const eligibleManagers = useMemo(() => {
    const custom = managers.filter((m) => m.capabilities?.supportsCustomSources);
    return custom.length > 0 ? custom : managers;
  }, [managers]);

  const initialManager =
    (defaultManager && eligibleManagers.some((m) => m.name === defaultManager)
      ? defaultManager
      : eligibleManagers[0]?.name) ?? "";

  const { handleSubmit, itemProps } = useForm<AddSourceValues>({
    initialValues: {
      manager: initialManager,
      name: "",
      url: "",
    },
    validation: {
      manager: FormValidation.Required,
      name: (value) => {
        if (!value || !value.trim()) return "Source name is required";
      },
      url: (value) => {
        if (value && value.trim() && !isHttpUrl(value.trim())) {
          return "Enter a valid http:// or https:// URL, or leave empty";
        }
      },
    },
    async onSubmit(values) {
      if (submittingRef.current) return;
      submittingRef.current = true;
      try {
        await runUniGetAction({
          loadingTitle: `Adding source "${values.name.trim()}"...`,
          successTitle: "Source Added",
          successMessage: `${values.name.trim()} added to ${formatManagerLabel(values.manager)}`,
          failureTitle: "Failed to Add Source",
          action: () => addSource(values.manager, values.name, values.url || undefined),
          onSuccess: () => {
            onSuccess();
            pop();
          },
        });
      } finally {
        submittingRef.current = false;
      }
    },
  });

  return (
    <Form
      navigationTitle="Add Package Source"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Source" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown title="Package Manager" {...itemProps.manager}>
        {eligibleManagers.map((m) => (
          <Form.Dropdown.Item key={m.name} value={m.name} title={m.displayName} />
        ))}
      </Form.Dropdown>
      <Form.TextField title="Source Name" placeholder="extras" {...itemProps.name} />
      <Form.TextField
        title="Source URL (Optional)"
        placeholder="https://example.com/bucket"
        info="Leave empty for known built-in sources such as Scoop buckets."
        {...itemProps.url}
      />
    </Form>
  );
}

function summarizeListing(label: string, listing: ManagerListingHealth): string[] {
  const count = listing.lastPackageCount !== null ? String(listing.lastPackageCount) : "—";
  const lastOk = listing.lastSuccessUtc ? formatTimestamp(listing.lastSuccessUtc) : "Never";
  const lastDuration =
    listing.recentDurationsMs.length > 0
      ? formatDurationMs(listing.recentDurationsMs[listing.recentDurationsMs.length - 1])
      : "—";
  const status =
    listing.consecutiveFailures > 0
      ? `Failed (${listing.consecutiveFailures}x)`
      : listing.lastSuccessUtc
        ? "OK"
        : "Not Run";
  return [label, status, count, lastOk, lastDuration];
}

function buildMaintenanceMarkdown(
  manager: ManagerInfo,
  maint: ManagerMaintenanceInfo | undefined,
  error?: Error,
): string {
  const sections: string[] = [`# ${escapeMarkdownText(manager.displayName)}`];

  if (error && !maint) {
    sections.push(`Could not load live maintenance diagnostics: ${escapeMarkdownText(error.message)}`);
  }

  const health = maint?.health ?? manager.health;
  if (health) {
    const healthRows = [
      summarizeListing("Installed", health.installed),
      summarizeListing("Updates", health.updates),
      summarizeListing("Search", health.search),
    ];
    sections.push(
      `## Listing Health\n\n${buildMarkdownTable(["Listing", "Status", "Packages", "Last Success", "Duration"], healthRows)}`,
    );
    if (health.reason) {
      sections.push(`> **Health Note:** ${escapeMarkdownText(health.reason)}`);
    }
  }

  const execRows: [string, string][] = [
    ["Manager ID", manager.name],
    ["Effective Executable", maint?.effectiveExecutablePath || manager.executablePath || "Not detected"],
    ["Configured Override", maint?.configuredExecutablePath || "Default"],
    ["Update Notifications", manager.notificationsSuppressed ? "Suppressed" : "Enabled"],
  ];
  sections.push(`## Configuration\n\n${buildKeyValueTable(execRows)}`);

  const cap = manager.capabilities;
  if (cap) {
    const capRows: [string, string][] = [
      ["Run as Administrator", cap.canRunAsAdmin ? "Yes" : "No"],
      ["Custom Versions", cap.supportsCustomVersions ? "Yes" : "No"],
      ["Custom Scopes", cap.supportsCustomScopes ? "Yes" : "No"],
      ["Custom Sources", cap.supportsCustomSources ? "Yes" : "No"],
      ["Pre-Release Packages", cap.supportsPreRelease ? "Yes" : "No"],
      ["Download Installers", cap.canDownloadInstaller ? "Yes" : "No"],
      ["Remove Data on Uninstall", cap.canRemoveDataOnUninstall ? "Yes" : "No"],
    ];
    sections.push(`## Capabilities\n\n${buildKeyValueTable(capRows)}`);
  }

  return sections.join("\n\n");
}

function ManagerMaintenanceView({ manager, onMutated }: { manager: ManagerInfo; onMutated: () => void }) {
  const abortable = useRef<AbortController | undefined>(undefined);

  const {
    data: maint,
    error,
    isLoading,
    revalidate,
  } = usePromise(
    async (name: string) => {
      const signal = abortable.current?.signal;
      return fetchManagerMaintenance(name, signal);
    },
    [manager.name],
    {
      abortable,
      failureToastOptions: {
        title: `Failed to Load ${manager.displayName} Maintenance`,
      },
    },
  );

  const visual = getManagerHealthVisual(
    maint?.enabled ?? manager.enabled,
    maint?.ready ?? manager.ready,
    (maint?.health ?? manager.health)?.state,
    (maint?.health ?? manager.health)?.needsAttention,
  );

  const supportedActions = maint?.supportedActions ?? ["reload"];
  const effectivePath = maint?.effectiveExecutablePath || manager.executablePath;

  const handleRunAction = async (actionName: string) => {
    const isReload = actionName.toLowerCase() === "reload";
    await runUniGetAction({
      loadingTitle: `Running ${formatActionLabel(actionName)} for ${manager.displayName}...`,
      successTitle: `${formatActionLabel(actionName)} Completed`,
      failureTitle: `Failed to Run ${formatActionLabel(actionName)}`,
      confirm: isReload
        ? undefined
        : {
            title: `Run "${formatActionLabel(actionName)}" on ${manager.displayName}?`,
            message: `UniGetUI requires confirmation for maintenance action "${actionName}".`,
            primaryTitle: formatActionLabel(actionName),
            destructive: true,
          },
      action: () =>
        isReload ? reloadManager(manager.name) : runManagerMaintenanceAction(manager.name, actionName, true),
      onSuccess: () => {
        revalidate();
        onMutated();
      },
    });
  };

  const handleToggleEnabled = async () => {
    const nextEnabled = !(maint?.enabled ?? manager.enabled);
    await runUniGetAction({
      loadingTitle: `${nextEnabled ? "Enabling" : "Disabling"} ${manager.displayName}...`,
      successTitle: nextEnabled ? "Manager Enabled" : "Manager Disabled",
      failureTitle: `Failed to ${nextEnabled ? "Enable" : "Disable"} ${manager.displayName}`,
      confirm: !nextEnabled
        ? {
            title: `Disable ${manager.displayName}?`,
            message: `UniGetUI will stop scanning and updating packages through ${manager.displayName} until re-enabled.`,
            primaryTitle: "Disable Manager",
            destructive: true,
          }
        : undefined,
      action: () => setManagerEnabled(manager.name, nextEnabled),
      onSuccess: () => {
        revalidate();
        onMutated();
      },
    });
  };

  return (
    <Detail
      navigationTitle={manager.displayName}
      isLoading={isLoading}
      markdown={buildMaintenanceMarkdown(manager, maint, error)}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item text={visual.label} color={visual.color} />
            <Detail.Metadata.TagList.Item
              text={(maint?.enabled ?? manager.enabled) ? "Enabled" : "Disabled"}
              color={(maint?.enabled ?? manager.enabled) ? Color.Green : Color.SecondaryText}
            />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="Manager ID" text={manager.name} />
          <Detail.Metadata.Label
            title="Installed Count"
            text={
              (maint?.health ?? manager.health)?.installed.lastPackageCount !== null
                ? String((maint?.health ?? manager.health)?.installed.lastPackageCount)
                : "—"
            }
          />
          <Detail.Metadata.Label
            title="Updates Count"
            text={
              (maint?.health ?? manager.health)?.updates.lastPackageCount !== null
                ? String((maint?.health ?? manager.health)?.updates.lastPackageCount)
                : "—"
            }
          />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Inspect">
            <Action.CopyToClipboard title="Copy Manager ID" content={manager.name} />
            {effectivePath && <Action.CopyToClipboard title="Copy Executable Path" content={effectivePath} />}
            <Action
              title="Refresh Diagnostics"
              icon={Icon.ArrowClockwise}
              shortcut={modShortcut([], "r")}
              onAction={revalidate}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Maintenance">
            {supportedActions.map((act) => (
              <Action
                key={act}
                title={formatActionLabel(act)}
                icon={act === "reload" ? Icon.ArrowClockwise : Icon.WrenchScrewdriver}
                style={act === "reload" ? Action.Style.Regular : Action.Style.Destructive}
                onAction={() => handleRunAction(act)}
              />
            ))}
            <Action
              title={(maint?.enabled ?? manager.enabled) ? "Disable Manager" : "Enable Manager"}
              icon={(maint?.enabled ?? manager.enabled) ? Icon.MinusCircle : Icon.CheckCircle}
              style={(maint?.enabled ?? manager.enabled) ? Action.Style.Destructive : Action.Style.Regular}
              onAction={handleToggleEnabled}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

export default function ManagersSourcesCommand() {
  const configFingerprint = getConfigFingerprint(readClientConfig());
  const cacheKey = `managers-sources:${configFingerprint}`;
  const [filter, setFilter] = useState<ViewFilter>("all");

  const { data, error, isLoading, isStale, revalidate } = useCachedQuery({
    cacheKey,
    fetcher: async (signal) => {
      const snapshot = await fetchManagersSourcesSnapshot(signal);
      if (snapshot.sourcesError) {
        const cached = readCachedEntry<ManagersSourcesSnapshot>(cacheKey);
        if (cached && cached.data.sources.length > 0) {
          return { ...snapshot, sources: cached.data.sources };
        }
      }
      return snapshot;
    },
    failureToastTitle: "Failed to Load Managers & Sources",
  });

  const managers = data?.managers ?? [];
  const sources = data?.sources ?? [];
  const sourcesError = data?.sourcesError ?? null;
  const showManagers = filter === "all" || filter === "managers";
  const showSources = filter === "all" || filter === "sources";
  const visibleCount =
    (showManagers ? managers.length : 0) + (showSources ? sources.length + (sourcesError ? 1 : 0) : 0);

  const sectionSubtitle = useMemo(() => {
    const parts: string[] = [];
    if (data?.connection) parts.push(formatConnectionBadge(data.connection));
    if (isStale) parts.push("Cached");
    if (data?.app?.systemRestartPending) {
      parts.push(`Restart pending (${data.app.systemRestartPendingPackages})`);
    }
    return parts.join(" · ");
  }, [data, isStale]);

  const handleReload = async (manager: ManagerInfo) => {
    await runUniGetAction({
      loadingTitle: `Reloading ${manager.displayName}...`,
      successTitle: "Manager Reloaded",
      failureTitle: `Failed to Reload ${manager.displayName}`,
      action: () => reloadManager(manager.name),
      onSuccess: () => revalidate(),
    });
  };

  const handleToggleEnabled = async (manager: ManagerInfo) => {
    const nextEnabled = !manager.enabled;
    await runUniGetAction({
      loadingTitle: `${nextEnabled ? "Enabling" : "Disabling"} ${manager.displayName}...`,
      successTitle: nextEnabled ? "Manager Enabled" : "Manager Disabled",
      failureTitle: `Failed to ${nextEnabled ? "Enable" : "Disable"} ${manager.displayName}`,
      confirm: !nextEnabled
        ? {
            title: `Disable ${manager.displayName}?`,
            message: `UniGetUI will stop listing and updating packages from ${manager.displayName} until re-enabled.`,
            primaryTitle: "Disable Manager",
            destructive: true,
          }
        : undefined,
      action: () => setManagerEnabled(manager.name, nextEnabled),
      onSuccess: () => revalidate(),
    });
  };

  const handleToggleNotifications = async (manager: ManagerInfo) => {
    const nextEnabled = manager.notificationsSuppressed;
    await runUniGetAction({
      loadingTitle: `Updating notifications for ${manager.displayName}...`,
      successTitle: nextEnabled ? "Update Notifications Enabled" : "Update Notifications Suppressed",
      failureTitle: "Failed to Update Notifications",
      action: () => setManagerNotifications(manager.name, nextEnabled),
      onSuccess: () => revalidate(),
    });
  };

  const handleRemoveSource = async (source: SourceInfo) => {
    await runUniGetAction({
      loadingTitle: `Removing source ${source.name}...`,
      successTitle: "Source Removed",
      failureTitle: `Failed to Remove ${source.name}`,
      confirm: {
        title: `Remove Source "${source.name}"?`,
        message: `Remove ${source.name} from ${formatManagerLabel(source.manager)}.`,
        primaryTitle: "Remove Source",
        destructive: true,
      },
      action: () => removeSource(source.manager, source.name, source.url || undefined),
      onSuccess: () => revalidate(),
    });
  };

  const handleOpenApp = async (page?: string) => {
    await runUniGetAction({
      loadingTitle: "Opening UniGetUI...",
      successTitle: "Opened UniGetUI",
      failureTitle: "Failed to Open UniGetUI",
      action: () => openUniGetUIWindow(page),
    });
  };

  const hasErrorWithoutData = Boolean(error && !data);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter package managers and sources..."
      searchBarAccessory={
        <List.Dropdown tooltip="Filter View" value={filter} onChange={(v) => setFilter(v as ViewFilter)}>
          <List.Dropdown.Item title={`All (${managers.length + sources.length})`} value="all" />
          <List.Dropdown.Item title={`Package Managers (${managers.length})`} value="managers" />
          <List.Dropdown.Item title={`Sources (${sources.length})`} value="sources" />
        </List.Dropdown>
      }
    >
      {hasErrorWithoutData && error ? (
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : filter === "sources" && sourcesError && sources.length === 0 ? (
        <ErrorEmptyView error={new Error(sourcesError)} onRetry={revalidate} />
      ) : visibleCount === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.HardDrive}
          title="No Managers or Sources Found"
          description="UniGetUI did not return any package managers or configured sources."
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open UniGetUI" icon={Icon.AppWindow} onAction={() => handleOpenApp("managers")} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {showManagers && managers.length > 0 && (
            <List.Section title={`Package Managers (${managers.length})`} subtitle={sectionSubtitle}>
              {managers.map((manager) => {
                const visual = getManagerHealthVisual(
                  manager.enabled,
                  manager.ready,
                  manager.health?.state,
                  manager.health?.needsAttention,
                );
                const installedCount = manager.health?.installed?.lastPackageCount;
                const updatesCount = manager.health?.updates?.lastPackageCount;

                const accessories: List.Item.Accessory[] = [];
                if (typeof installedCount === "number") {
                  accessories.push({ text: `${installedCount} installed` });
                }
                if (typeof updatesCount === "number" && updatesCount > 0) {
                  accessories.push({ tag: { value: `${updatesCount} updates`, color: Color.Green } });
                }
                accessories.push({
                  tag: { value: visual.label, color: visual.color },
                });

                return (
                  <List.Item
                    key={`mgr:${manager.name}`}
                    icon={{ source: visual.icon, tintColor: visual.color }}
                    title={manager.displayName}
                    subtitle={manager.executablePath ? shortenHomePath(manager.executablePath) : manager.name}
                    keywords={[manager.name, manager.displayName, visual.label, manager.executablePath]}
                    accessories={accessories}
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section title="Inspect">
                          <Action.Push
                            title="Inspect Manager Maintenance"
                            icon={Icon.WrenchScrewdriver}
                            target={<ManagerMaintenanceView manager={manager} onMutated={revalidate} />}
                          />
                          <Action.CopyToClipboard
                            title="Copy Manager ID"
                            content={manager.name}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                          />
                          {manager.executablePath && (
                            <Action.CopyToClipboard title="Copy Executable Path" content={manager.executablePath} />
                          )}
                        </ActionPanel.Section>

                        <ActionPanel.Section title="Manage">
                          <Action
                            title="Reload Manager"
                            icon={Icon.ArrowClockwise}
                            shortcut={modShortcut([], "l")}
                            onAction={() => handleReload(manager)}
                          />
                          {manager.capabilities?.supportsCustomSources && (
                            <Action.Push
                              title={`Add Source for ${manager.displayName}`}
                              icon={Icon.Plus}
                              shortcut={modShortcut([], "n")}
                              target={
                                <AddSourceForm
                                  managers={managers}
                                  defaultManager={manager.name}
                                  onSuccess={revalidate}
                                />
                              }
                            />
                          )}
                          <Action
                            title={
                              manager.notificationsSuppressed
                                ? "Enable Update Notifications"
                                : "Suppress Update Notifications"
                            }
                            icon={manager.notificationsSuppressed ? Icon.Bell : Icon.BellDisabled}
                            onAction={() => handleToggleNotifications(manager)}
                          />
                          <Action
                            title="Open Managers in UniGetUI"
                            icon={Icon.AppWindow}
                            onAction={() => handleOpenApp("managers")}
                          />
                          <Action
                            title="Refresh"
                            icon={Icon.ArrowClockwise}
                            shortcut={modShortcut([], "r")}
                            onAction={revalidate}
                          />
                          <Action
                            title="Open Extension Preferences"
                            icon={Icon.Gear}
                            onAction={openExtensionPreferences}
                          />
                        </ActionPanel.Section>

                        <ActionPanel.Section title="State">
                          <Action
                            title={manager.enabled ? "Disable Manager" : "Enable Manager"}
                            icon={manager.enabled ? Icon.MinusCircle : Icon.CheckCircle}
                            style={manager.enabled ? Action.Style.Destructive : Action.Style.Regular}
                            onAction={() => handleToggleEnabled(manager)}
                          />
                        </ActionPanel.Section>
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          )}

          {showSources && (sources.length > 0 || sourcesError) && (
            <List.Section
              title={`Package Sources (${sources.length})`}
              subtitle={sourcesError ? "Failed to refresh sources" : !showManagers ? sectionSubtitle : undefined}
            >
              {sourcesError && (
                <List.Item
                  key="src-error"
                  icon={{ source: Icon.Warning, tintColor: Color.Red }}
                  title="Failed to Load Package Sources"
                  subtitle={sourcesError}
                  actions={
                    <ActionPanel>
                      <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
                      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                    </ActionPanel>
                  }
                />
              )}
              {sources.map((source) => {
                const hasUrl = isHttpUrl(source.url);
                const accessories: List.Item.Accessory[] = [];
                if (source.isConfigured) {
                  accessories.push({ tag: { value: "Configured", color: Color.Green } });
                } else if (source.isKnown) {
                  accessories.push({ tag: { value: "Known", color: Color.SecondaryText } });
                }
                accessories.push({
                  tag: {
                    value: formatManagerLabel(source.manager),
                    color: getManagerColor(source.manager),
                  },
                });

                return (
                  <List.Item
                    key={`src:${source.manager}:${source.name}:${source.url}`}
                    icon={{
                      source: Icon.Globe,
                      tintColor: source.isConfigured ? Color.Green : Color.SecondaryText,
                    }}
                    title={source.name}
                    subtitle={source.url || source.displayName}
                    keywords={[source.manager, formatManagerLabel(source.manager), source.name, source.url]}
                    accessories={accessories}
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section title="Inspect">
                          {hasUrl ? (
                            <>
                              <Action.OpenInBrowser title="Open Source URL" url={source.url} />
                              <Action.CopyToClipboard
                                title="Copy Source Name"
                                content={source.name}
                                shortcut={Keyboard.Shortcut.Common.Copy}
                              />
                              <Action.CopyToClipboard title="Copy Source URL" content={source.url} />
                            </>
                          ) : (
                            <>
                              <Action.CopyToClipboard title="Copy Source Name" content={source.name} />
                              <Action.CopyToClipboard
                                title="Copy Manager ID"
                                content={source.manager}
                                shortcut={Keyboard.Shortcut.Common.Copy}
                              />
                            </>
                          )}
                        </ActionPanel.Section>

                        <ActionPanel.Section title="Manage">
                          <Action.Push
                            title="Add Package Source"
                            icon={Icon.Plus}
                            shortcut={modShortcut([], "n")}
                            target={
                              <AddSourceForm
                                managers={managers}
                                defaultManager={source.manager}
                                onSuccess={revalidate}
                              />
                            }
                          />
                          <Action
                            title="Refresh"
                            icon={Icon.ArrowClockwise}
                            shortcut={modShortcut([], "r")}
                            onAction={revalidate}
                          />
                          <Action
                            title="Open Extension Preferences"
                            icon={Icon.Gear}
                            onAction={openExtensionPreferences}
                          />
                        </ActionPanel.Section>

                        {source.isConfigured && (
                          <ActionPanel.Section title="Danger Zone">
                            <Action
                              title="Remove Source"
                              icon={Icon.Trash}
                              style={Action.Style.Destructive}
                              shortcut={Keyboard.Shortcut.Common.Remove}
                              onAction={() => handleRemoveSource(source)}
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
        </>
      )}
    </List>
  );
}
