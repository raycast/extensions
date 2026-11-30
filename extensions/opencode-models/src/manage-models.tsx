import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AI,
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  List,
  Toast,
  confirmAlert,
  openExtensionPreferences,
  showToast,
  Keyboard,
} from "@raycast/api";
import { buildCatalogEntries, type CatalogEntry } from "./lib/catalog.ts";
import { createBridgeRpcClient, createOpenCodeClient } from "./lib/client.ts";
import { formatOpenCodeError } from "./lib/errors.ts";
import { cleanupAllRaycastSessions } from "./lib/history.ts";
import { createRaycastStorage, getSupportPath, readPreferences } from "./lib/raycast-adapter.ts";
import { connectToOpenCodeService, type ServiceConnection } from "./lib/service.ts";
import {
  loadCuration,
  setProviderModelsEnabled,
  toggleModelEnabled,
  toggleProviderEnabled,
  type CurationState,
} from "./lib/storage.ts";
import { ensureWorkspace } from "./lib/workspace.ts";

interface ManageModelsState {
  connection?: ServiceConnection;
  entries: CatalogEntry[];
  curation: CurationState;
  bridgeStatus: { ready: boolean; detail: string };
  workspaceDir?: string;
  error?: string;
}

function formatContextWindow(tokens: number | undefined): string | undefined {
  if (!tokens || tokens <= 0) return undefined;
  if (tokens >= 1_000_000) {
    const m = tokens / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  if (tokens >= 1000) {
    return `${Math.round(tokens / 1000)}K`;
  }
  return String(tokens);
}

function formatPricePerMillion(usd: number): string {
  if (usd === 0) return "Free";
  return `$${Number(usd.toFixed(4))} / 1M`;
}

export default function Command() {
  const storage = useMemo(() => createRaycastStorage(), []);
  const supportPath = useMemo(() => getSupportPath(), []);

  const [isLoading, setIsLoading] = useState(true);
  const [showingDetail, setShowingDetail] = useState(false);
  const [filterValue, setFilterValue] = useState("all");
  const [state, setState] = useState<ManageModelsState>({
    entries: [],
    curation: { disabledProviders: [], disabledModels: [] },
    bridgeStatus: { ready: false, detail: "Checking bridge plugin..." },
  });

  const loadData = useCallback(
    async (options?: { forceAutoStart?: boolean }) => {
      setIsLoading(true);
      const prefs = readPreferences();
      try {
        const connection = await connectToOpenCodeService(prefs, {
          forceAutoStart: options?.forceAutoStart,
        });
        const client = createOpenCodeClient(connection);
        const ensured = await ensureWorkspace(supportPath);
        const bridge = createBridgeRpcClient(client, ensured.workspaceDir);

        const [modelsRes, providersRes, defaultRes, curation, bridgeCheck] = await Promise.all([
          client.model.list(),
          client.provider.list(),
          client.model.default().catch(() => undefined),
          loadCuration(storage),
          bridge.waitForReady(prefs.serverUrl ? 1500 : 8000),
        ]);

        const entries = buildCatalogEntries(modelsRes.data, providersRes.data, defaultRes?.data ?? undefined, curation);
        setState({
          connection,
          entries,
          curation,
          workspaceDir: ensured.workspaceDir,
          bridgeStatus: bridgeCheck.ready
            ? { ready: true, detail: `Active (v${bridgeCheck.version})` }
            : { ready: false, detail: bridgeCheck.reason },
        });
      } catch (err) {
        const curation = await loadCuration(storage).catch(() => ({ disabledProviders: [], disabledModels: [] }));
        setState({
          entries: [],
          curation,
          bridgeStatus: { ready: false, detail: "Service offline" },
          error: formatOpenCodeError(err),
        });
      } finally {
        setIsLoading(false);
      }
    },
    [storage, supportPath],
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const recomputeWithCuration = useCallback(async (nextCuration: CurationState, toastTitle: string) => {
    setState((prev) => ({
      ...prev,
      curation: nextCuration,
      entries: prev.entries.map((entry) => {
        const isProviderDisabled = nextCuration.disabledProviders.includes(entry.providerID);
        const isModelDisabled = nextCuration.disabledModels.includes(entry.id);
        return {
          ...entry,
          isProviderDisabled,
          isModelDisabled,
          isEnabledInRaycast: !isProviderDisabled && !isModelDisabled,
        };
      }),
    }));
    try {
      await AI.refreshModels();
      await showToast({ style: Toast.Style.Success, title: toastTitle });
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Saved preference, but failed to refresh Raycast",
        message: formatOpenCodeError(err),
      });
    }
  }, []);

  const handleToggleModel = useCallback(
    async (entry: CatalogEntry) => {
      const next = await toggleModelEnabled(storage, entry.id);
      const willBeDisabled = next.disabledModels.includes(entry.id);
      await recomputeWithCuration(next, willBeDisabled ? `Disabled ${entry.title}` : `Enabled ${entry.title}`);
    },
    [recomputeWithCuration, storage],
  );

  const handleToggleProvider = useCallback(
    async (providerID: string, providerName: string) => {
      const next = await toggleProviderEnabled(storage, providerID);
      const isHidden = next.disabledProviders.includes(providerID);
      await recomputeWithCuration(next, isHidden ? `Hid provider ${providerName}` : `Shown provider ${providerName}`);
    },
    [recomputeWithCuration, storage],
  );

  const handleSetProviderModels = useCallback(
    async (providerID: string, providerName: string, modelIds: string[], enabled: boolean) => {
      const next = await setProviderModelsEnabled(storage, providerID, modelIds, enabled);
      await recomputeWithCuration(
        next,
        enabled ? `Enabled all ${providerName} models` : `Disabled all ${providerName} models`,
      );
    },
    [recomputeWithCuration, storage],
  );

  const handleRefresh = useCallback(async () => {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Refreshing OpenCode models..." });
    await loadData();
    try {
      await AI.refreshModels();
      toast.style = Toast.Style.Success;
      toast.title = "Models refreshed";
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to refresh Raycast models";
      toast.message = formatOpenCodeError(err);
    }
  }, [loadData]);

  const handleStartService = useCallback(async () => {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Starting OpenCode service..." });
    await loadData({ forceAutoStart: true });
    try {
      await AI.refreshModels();
      toast.style = Toast.Style.Success;
      toast.title = "OpenCode service ready";
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not start OpenCode service";
      toast.message = formatOpenCodeError(err);
    }
  }, [loadData]);

  const handleCleanupSessions = useCallback(async () => {
    if (!state.connection || !state.workspaceDir) return;
    const confirmed = await confirmAlert({
      title: "Clean Up Raycast OpenCode Sessions?",
      message:
        "This removes all Raycast-managed chat sessions from the isolated OpenCode workspace and resets session cache.",
      primaryAction: {
        title: "Clean Up",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    const toast = await showToast({ style: Toast.Style.Animated, title: "Cleaning up sessions..." });
    try {
      const client = createOpenCodeClient(state.connection);
      const removed = await cleanupAllRaycastSessions(client, storage, state.workspaceDir);
      toast.style = Toast.Style.Success;
      toast.title = `Cleaned up ${removed} OpenCode ${removed === 1 ? "session" : "sessions"}`;
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to clean up sessions";
      toast.message = formatOpenCodeError(err);
    }
  }, [state.connection, state.workspaceDir, storage]);

  const providers = useMemo(() => {
    const map = new Map<string, { id: string; name: string; entries: CatalogEntry[] }>();
    for (const entry of state.entries) {
      const group = map.get(entry.providerID);
      if (group) {
        group.entries.push(entry);
      } else {
        map.set(entry.providerID, {
          id: entry.providerID,
          name: entry.providerName,
          entries: [entry],
        });
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [state.entries]);

  const visibleGroups = useMemo(() => {
    return providers
      .map((group) => {
        const filtered = group.entries.filter((entry) => {
          if (filterValue === "enabled") return entry.isEnabledInRaycast;
          if (filterValue === "disabled") return !entry.isEnabledInRaycast;
          if (filterValue.startsWith("provider:")) {
            return entry.providerID === filterValue.slice("provider:".length);
          }
          return true;
        });
        return { ...group, entries: filtered };
      })
      .filter((group) => group.entries.length > 0);
  }, [filterValue, providers]);

  const enabledTotal = useMemo(() => state.entries.filter((entry) => entry.isEnabledInRaycast).length, [state.entries]);

  if (state.error && state.entries.length === 0) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder="Search OpenCode models...">
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="OpenCode Service Unavailable"
          description={state.error}
          actions={
            <ActionPanel>
              <Action title="Start OpenCode Service" icon={Icon.Play} onAction={handleStartService} />
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => void loadData()}
              />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showingDetail}
      searchBarPlaceholder="Search OpenCode models or providers..."
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Models" value={filterValue} onChange={setFilterValue}>
          <List.Dropdown.Item title={`All Models (${state.entries.length})`} value="all" />
          <List.Dropdown.Item title={`Enabled Only (${enabledTotal})`} value="enabled" />
          <List.Dropdown.Item title={`Disabled Only (${state.entries.length - enabledTotal})`} value="disabled" />
          <List.Dropdown.Section title="Providers">
            {providers.map((provider) => (
              <List.Dropdown.Item
                key={provider.id}
                title={`${provider.name} (${provider.entries.length})`}
                value={`provider:${provider.id}`}
              />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {state.connection ? (
        <List.Section title="OpenCode Service">
          <List.Item
            title={`OpenCode v${state.connection.info.version}`}
            subtitle={state.connection.endpoint.url}
            icon={{
              source: state.bridgeStatus.ready ? Icon.CheckCircle : Icon.Warning,
              tintColor: state.bridgeStatus.ready ? Color.Green : Color.Orange,
            }}
            accessories={[
              {
                tag: {
                  value: state.bridgeStatus.ready ? "Bridge Active" : "Bridge Issue",
                  color: state.bridgeStatus.ready ? Color.Green : Color.Orange,
                },
                tooltip: state.bridgeStatus.detail,
              },
              {
                text: `${enabledTotal}/${state.entries.length} enabled`,
              },
            ]}
            detail={
              <List.Item.Detail
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Service URL" text={state.connection.endpoint.url} />
                    <List.Item.Detail.Metadata.Label
                      title="Server Mode"
                      text={state.connection.isCustomServer ? "Custom Server URL" : "Local Background Service"}
                    />
                    <List.Item.Detail.Metadata.Label
                      title="OpenCode Version"
                      text={`v${state.connection.info.version}`}
                    />
                    <List.Item.Detail.Metadata.Label title="Bridge Plugin" text={state.bridgeStatus.detail} />
                    {state.workspaceDir ? (
                      <List.Item.Detail.Metadata.Label title="Isolated Workspace" text={state.workspaceDir} />
                    ) : null}
                    <List.Item.Detail.Metadata.Label
                      title="Models"
                      text={`${enabledTotal} enabled / ${state.entries.length} total`}
                    />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <Action
                  title="Refresh Models"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={handleRefresh}
                />
                <Action
                  title={showingDetail ? "Hide Details" : "Show Details"}
                  icon={Icon.Sidebar}
                  shortcut={{ modifiers: ["cmd"], key: "d" }}
                  onAction={() => setShowingDetail((prev) => !prev)}
                />
                <Action
                  title="Clean up Raycast Sessions"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "backspace" }}
                  onAction={handleCleanupSessions}
                />
                <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}

      {visibleGroups.map((group) => {
        const enabledInGroup = group.entries.filter((e) => e.isEnabledInRaycast).length;
        const groupModelIds = group.entries.map((e) => e.id);
        const providerHidden = state.curation.disabledProviders.includes(group.id);

        return (
          <List.Section
            key={group.id}
            title={group.name}
            subtitle={
              providerHidden
                ? `Provider hidden (${group.entries.length} models)`
                : `${enabledInGroup}/${group.entries.length} enabled`
            }
          >
            {group.entries.map((entry) => {
              const ctx = formatContextWindow(entry.contextWindow);
              const primaryCost = entry.cost[0];
              const accessories: List.Item.Accessory[] = [];

              if (entry.capabilities.tools?.supported) {
                accessories.push({ icon: Icon.Hammer, tooltip: "Supports Tool Calling" });
              }
              if (entry.capabilities.vision) {
                accessories.push({ icon: Icon.Eye, tooltip: "Supports Vision / Images" });
              }
              if (entry.capabilities.reasoningEffort?.supported) {
                accessories.push({
                  icon: Icon.Stars,
                  tooltip: `Reasoning Effort: ${entry.capabilities.reasoningEffort.options.join(", ")}`,
                });
              }
              if (ctx) {
                accessories.push({
                  text: ctx,
                  tooltip: `Context Window: ${entry.contextWindow?.toLocaleString()} tokens`,
                });
              }
              if (entry.isDefault) {
                accessories.push({ tag: { value: "Default", color: Color.Blue } });
              }
              if (entry.isLocal) {
                accessories.push({ tag: { value: "Local", color: Color.Purple } });
              }
              if (!entry.isEnabledInRaycast) {
                accessories.push({
                  tag: {
                    value: entry.isProviderDisabled ? "Provider Hidden" : "Disabled",
                    color: Color.SecondaryText,
                  },
                });
              }

              return (
                <List.Item
                  key={entry.id}
                  title={entry.title}
                  subtitle={showingDetail ? undefined : entry.description}
                  keywords={[entry.providerID, entry.providerName, entry.modelId, entry.name]}
                  icon={
                    entry.isEnabledInRaycast
                      ? { source: Icon.CheckCircle, tintColor: Color.Green }
                      : { source: Icon.Circle, tintColor: Color.SecondaryText }
                  }
                  accessories={accessories}
                  detail={
                    <List.Item.Detail
                      metadata={
                        <List.Item.Detail.Metadata>
                          <List.Item.Detail.Metadata.Label title="Raycast Title" text={entry.title} />
                          <List.Item.Detail.Metadata.Label title="Model ID" text={entry.id} />
                          <List.Item.Detail.Metadata.Label
                            title="Provider"
                            text={`${entry.providerName} (${entry.providerID})`}
                          />
                          <List.Item.Detail.Metadata.Label
                            title="Raycast Picker"
                            text={
                              entry.isEnabledInRaycast
                                ? "Enabled"
                                : entry.isProviderDisabled
                                  ? "Hidden via Provider Toggle"
                                  : "Disabled"
                            }
                          />
                          <List.Item.Detail.Metadata.Label title="OpenCode Status" text={entry.status} />
                          <List.Item.Detail.Metadata.Separator />
                          <List.Item.Detail.Metadata.Label
                            title="Context Window"
                            text={entry.contextWindow ? `${entry.contextWindow.toLocaleString()} tokens` : "Unknown"}
                          />
                          <List.Item.Detail.Metadata.Label
                            title="Max Output"
                            text={
                              entry.maxOutputTokens ? `${entry.maxOutputTokens.toLocaleString()} tokens` : "Unknown"
                            }
                          />
                          <List.Item.Detail.Metadata.Label
                            title="Tool Calling"
                            text={entry.capabilities.tools?.supported ? "Supported" : "Not supported"}
                          />
                          <List.Item.Detail.Metadata.Label
                            title="Vision"
                            text={
                              entry.capabilities.vision
                                ? entry.capabilities.vision.mediaTypes.join(", ")
                                : "Not supported"
                            }
                          />
                          <List.Item.Detail.Metadata.Label
                            title="Temperature"
                            text={entry.capabilities.temperature?.supported ? "Supported" : "Fixed by model"}
                          />
                          <List.Item.Detail.Metadata.Label
                            title="Reasoning Variants"
                            text={
                              entry.capabilities.reasoningEffort?.supported
                                ? `${entry.capabilities.reasoningEffort.options.join(", ")} (default: ${entry.capabilities.reasoningEffort.default})`
                                : "None"
                            }
                          />
                          {primaryCost ? (
                            <>
                              <List.Item.Detail.Metadata.Separator />
                              <List.Item.Detail.Metadata.Label
                                title="Input Pricing"
                                text={formatPricePerMillion(primaryCost.input)}
                              />
                              <List.Item.Detail.Metadata.Label
                                title="Output Pricing"
                                text={formatPricePerMillion(primaryCost.output)}
                              />
                              <List.Item.Detail.Metadata.Label
                                title="Cache Read / Write"
                                text={`${formatPricePerMillion(primaryCost.cache.read)} · ${formatPricePerMillion(primaryCost.cache.write)}`}
                              />
                            </>
                          ) : null}
                        </List.Item.Detail.Metadata>
                      }
                    />
                  }
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Model">
                        <Action
                          title={entry.isModelDisabled ? "Enable Model" : "Disable Model"}
                          icon={entry.isModelDisabled ? Icon.CheckCircle : Icon.XMarkCircle}
                          onAction={() => void handleToggleModel(entry)}
                        />
                        <Action
                          title={showingDetail ? "Hide Details" : "Show Details"}
                          icon={Icon.Sidebar}
                          shortcut={{ modifiers: ["cmd"], key: "d" }}
                          onAction={() => setShowingDetail((prev) => !prev)}
                        />
                      </ActionPanel.Section>
                      <ActionPanel.Section title="Provider">
                        <Action
                          title={
                            providerHidden
                              ? `Show Provider (${entry.providerName})`
                              : `Hide Provider (${entry.providerName})`
                          }
                          icon={providerHidden ? Icon.Eye : Icon.EyeDisabled}
                          shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                          onAction={() => void handleToggleProvider(entry.providerID, entry.providerName)}
                        />
                        <Action
                          title={`Enable All in ${entry.providerName}`}
                          icon={Icon.Check}
                          onAction={() =>
                            void handleSetProviderModels(entry.providerID, entry.providerName, groupModelIds, true)
                          }
                        />
                        <Action
                          title={`Disable All in ${entry.providerName}`}
                          icon={Icon.MinusCircle}
                          onAction={() =>
                            void handleSetProviderModels(entry.providerID, entry.providerName, groupModelIds, false)
                          }
                        />
                      </ActionPanel.Section>
                      <ActionPanel.Section title="OpenCode">
                        <Action
                          title="Refresh Models"
                          icon={Icon.ArrowClockwise}
                          shortcut={Keyboard.Shortcut.Common.Refresh}
                          onAction={handleRefresh}
                        />
                        <Action
                          title="Clean up Raycast Sessions"
                          icon={Icon.Trash}
                          style={Action.Style.Destructive}
                          shortcut={{ modifiers: ["cmd", "shift"], key: "backspace" }}
                          onAction={handleCleanupSessions}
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
        );
      })}
    </List>
  );
}
