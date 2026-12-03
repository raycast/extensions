import { useCallback, useMemo, useState } from "react";
import {
  AI,
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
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
  type StorageAdapter,
} from "./lib/storage.ts";
import { ensureWorkspace } from "./lib/workspace.ts";

interface ManageModelsData {
  connection: ServiceConnection;
  entries: CatalogEntry[];
  curation: CurationState;
  bridgeStatus: { ready: boolean; detail: string };
  workspaceDir: string;
}

async function loadManageModelsData(storage: StorageAdapter, supportPath: string): Promise<ManageModelsData> {
  const prefs = readPreferences();
  try {
    const connection = await connectToOpenCodeService(prefs);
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
    return {
      connection,
      entries,
      curation,
      workspaceDir: ensured.workspaceDir,
      bridgeStatus: bridgeCheck.ready
        ? { ready: true, detail: `Active (v${bridgeCheck.version})` }
        : { ready: false, detail: bridgeCheck.reason },
    };
  } catch (err) {
    throw new Error(formatOpenCodeError(err), { cause: err });
  }
}

function applyCurationToData(prev: ManageModelsData, nextCuration: CurationState): ManageModelsData {
  return {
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
  };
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

  const [showingDetail, setShowingDetail] = useState(false);
  const [filterValue, setFilterValue] = useState("all");

  const { data, isLoading, error, revalidate, mutate } = usePromise(loadManageModelsData, [storage, supportPath], {
    failureToastOptions: { title: "OpenCode Service Unavailable" },
  });

  const entries = useMemo(() => data?.entries ?? [], [data?.entries]);
  const curation = data?.curation ?? { disabledProviders: [], disabledModels: [] };

  const applyCurationUpdate = useCallback(
    async (updateFn: () => Promise<CurationState>, toastTitleFor: (next: CurationState) => string) => {
      let nextCuration: CurationState;
      try {
        nextCuration = await updateFn();
      } catch (err) {
        await showFailureToast(err, { title: "Failed to save model preference" });
        return;
      }

      if (data) {
        await mutate(Promise.resolve(), {
          optimisticUpdate: (prev) => applyCurationToData(prev ?? data, nextCuration),
          shouldRevalidateAfter: false,
        });
      }

      try {
        await AI.refreshModels();
        await showToast({ style: Toast.Style.Success, title: toastTitleFor(nextCuration) });
      } catch (err) {
        await showFailureToast(err, { title: "Saved preference, but failed to refresh Raycast" });
      }
    },
    [data, mutate],
  );

  const handleToggleModel = useCallback(
    async (entry: CatalogEntry) => {
      await applyCurationUpdate(
        () => toggleModelEnabled(storage, entry.id),
        (next) => (next.disabledModels.includes(entry.id) ? `Disabled ${entry.title}` : `Enabled ${entry.title}`),
      );
    },
    [applyCurationUpdate, storage],
  );

  const handleToggleProvider = useCallback(
    async (providerID: string, providerName: string) => {
      await applyCurationUpdate(
        () => toggleProviderEnabled(storage, providerID),
        (next) =>
          next.disabledProviders.includes(providerID)
            ? `Hid provider ${providerName}`
            : `Shown provider ${providerName}`,
      );
    },
    [applyCurationUpdate, storage],
  );

  const handleSetProviderModels = useCallback(
    async (providerID: string, providerName: string, modelIds: string[], enabled: boolean) => {
      await applyCurationUpdate(
        () => setProviderModelsEnabled(storage, providerID, modelIds, enabled),
        () => (enabled ? `Enabled all ${providerName} models` : `Disabled all ${providerName} models`),
      );
    },
    [applyCurationUpdate, storage],
  );

  const handleRefresh = useCallback(async () => {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Refreshing OpenCode models..." });
    try {
      const result: unknown = await revalidate();
      if (result instanceof Error || !result) {
        throw result instanceof Error ? result : new Error("Failed to load models from OpenCode.");
      }
      await AI.refreshModels();
      toast.style = Toast.Style.Success;
      toast.title = "Models refreshed";
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to refresh OpenCode models";
      toast.message = formatOpenCodeError(err);
    }
  }, [revalidate]);

  const handleStartService = useCallback(async () => {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Starting OpenCode service..." });
    try {
      await connectToOpenCodeService(readPreferences(), { forceAutoStart: true });
      const result: unknown = await revalidate();
      if (result instanceof Error || !result) {
        throw result instanceof Error ? result : new Error("Failed to load models from OpenCode.");
      }
      await AI.refreshModels();
      toast.style = Toast.Style.Success;
      toast.title = "OpenCode service ready";
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not start OpenCode service";
      toast.message = formatOpenCodeError(err);
    }
  }, [revalidate]);

  const handleCleanupSessions = useCallback(async () => {
    if (!data?.connection || !data?.workspaceDir) return;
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
      const client = createOpenCodeClient(data.connection);
      const bridge = createBridgeRpcClient(client, data.workspaceDir);
      const removed = await cleanupAllRaycastSessions(client, storage, data.workspaceDir, bridge);
      toast.style = Toast.Style.Success;
      toast.title = `Cleaned up ${removed} OpenCode ${removed === 1 ? "session" : "sessions"}`;
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to clean up sessions";
      toast.message = formatOpenCodeError(err);
    }
  }, [data?.connection, data?.workspaceDir, storage]);

  const providers = useMemo(() => {
    const map = new Map<string, { id: string; name: string; entries: CatalogEntry[] }>();
    for (const entry of entries) {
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
  }, [entries]);

  const providerModelIdsById = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const provider of providers) {
      map.set(
        provider.id,
        provider.entries.map((entry) => entry.id),
      );
    }
    return map;
  }, [providers]);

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

  const enabledTotal = useMemo(() => entries.filter((entry) => entry.isEnabledInRaycast).length, [entries]);

  if (error && !data) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder="Search OpenCode models...">
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="OpenCode Service Unavailable"
          description={formatOpenCodeError(error)}
          actions={
            <ActionPanel>
              <Action title="Start OpenCode Service" icon={Icon.Play} onAction={handleStartService} />
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => void revalidate()}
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
          <List.Dropdown.Item title={`All Models (${entries.length})`} value="all" />
          <List.Dropdown.Item title={`Enabled Only (${enabledTotal})`} value="enabled" />
          <List.Dropdown.Item title={`Disabled Only (${entries.length - enabledTotal})`} value="disabled" />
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
      {data?.connection ? (
        <List.Section title="OpenCode Service">
          <List.Item
            title={`OpenCode v${data.connection.info.version}`}
            subtitle={data.connection.endpoint.url}
            icon={{
              source: data.bridgeStatus.ready ? Icon.CheckCircle : Icon.Warning,
              tintColor: data.bridgeStatus.ready ? Color.Green : Color.Orange,
            }}
            accessories={[
              {
                tag: {
                  value: data.bridgeStatus.ready ? "Bridge Active" : "Bridge Issue",
                  color: data.bridgeStatus.ready ? Color.Green : Color.Orange,
                },
                tooltip: data.bridgeStatus.detail,
              },
              {
                text: `${enabledTotal}/${entries.length} enabled`,
              },
            ]}
            detail={
              <List.Item.Detail
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Service URL" text={data.connection.endpoint.url} />
                    <List.Item.Detail.Metadata.Label
                      title="Server Mode"
                      text={data.connection.isCustomServer ? "Custom Server URL" : "Local Background Service"}
                    />
                    <List.Item.Detail.Metadata.Label
                      title="OpenCode Version"
                      text={`v${data.connection.info.version}`}
                    />
                    <List.Item.Detail.Metadata.Label title="Bridge Plugin" text={data.bridgeStatus.detail} />
                    {data.workspaceDir ? (
                      <List.Item.Detail.Metadata.Label title="Isolated Workspace" text={data.workspaceDir} />
                    ) : null}
                    <List.Item.Detail.Metadata.Label
                      title="Models"
                      text={`${enabledTotal} enabled / ${entries.length} total`}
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
        const fullGroupModelIds = providerModelIdsById.get(group.id) ?? group.entries.map((e) => e.id);
        const providerHidden = curation.disabledProviders.includes(group.id);

        return (
          <List.Section
            key={group.id}
            title={group.name}
            subtitle={
              providerHidden
                ? `Provider hidden (${fullGroupModelIds.length} models)`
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
                            void handleSetProviderModels(entry.providerID, entry.providerName, fullGroupModelIds, true)
                          }
                        />
                        <Action
                          title={`Disable All in ${entry.providerName}`}
                          icon={Icon.MinusCircle}
                          onAction={() =>
                            void handleSetProviderModels(entry.providerID, entry.providerName, fullGroupModelIds, false)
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
