import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Color,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, useCachedPromise, useForm } from "@raycast/utils";
import { useState } from "react";
import {
  addCustomCountryServer,
  CountryServerEntry,
  getCountryFlag,
  getEntryDisplayName,
  importServersFromClipboardText,
  loadSubscriptionCatalog,
  recordDiscoveredServer,
  removeSavedCountryServer,
  resolveHappMatchNames,
  stripLeadingFlag,
  SubscriptionGroup,
  withLocalizedNames,
} from "./lib/countries";
import { normalizeServerNameToEnglish } from "./lib/country-names";
import { getHappStatus, HappStatus, switchHappServerAndConnect } from "./lib/happ";
import { formatPingValue, getPingColor, measureServerTcpPing, pingAllServers, ServerTcpPingResult } from "./lib/ping";

interface AddCountryFormValues {
  subscriptionKey?: string;
  name: string;
  host: string;
  port: string;
}

function AddCountryForm({
  groups,
  defaultSubId,
  defaultGroupKey,
  onAdded,
}: {
  groups: SubscriptionGroup[];
  defaultSubId: number | null;
  defaultGroupKey?: string;
  onAdded: () => void | Promise<void>;
}) {
  const { pop } = useNavigation();
  const initialKey =
    defaultGroupKey ?? groups.find((g) => g.subscriptionId === defaultSubId)?.key ?? groups[0]?.key ?? "";

  const { handleSubmit, itemProps } = useForm<AddCountryFormValues>({
    initialValues: {
      subscriptionKey: initialKey,
      name: "",
      host: "",
      port: "443",
    },
    validation: {
      name: (value) => (!value?.trim() ? FormValidation.Required : undefined),
      port: (value) => {
        const trimmed = value?.trim();
        if (!trimmed) return undefined;
        const parsed = Number(trimmed);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
          return "Enter a valid port between 1 and 65535";
        }
        return undefined;
      },
    },
    async onSubmit(values) {
      const trimmedName = values.name.trim();
      const parsedPort = values.port.trim() ? Number.parseInt(values.port.trim(), 10) : undefined;
      const selectedGroup = groups.find((g) => g.key === values.subscriptionKey);
      await addCustomCountryServer({
        name: trimmedName,
        host: values.host.trim() || undefined,
        port: Number.isFinite(parsedPort) ? parsedPort : undefined,
        subscriptionId: selectedGroup ? selectedGroup.subscriptionId : defaultSubId,
        subscriptionTitle: selectedGroup?.title ?? null,
        groupKey: selectedGroup?.key ?? null,
      });
      await onAdded();
      await showToast({
        style: Toast.Style.Success,
        title: `Added "${normalizeServerNameToEnglish(trimmedName)}"`,
      });
      pop();
    },
  });

  return (
    <Form
      navigationTitle="Add Happ Country / Server"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Country" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      {groups.length > 0 && (
        <Form.Dropdown title="Subscription" {...itemProps.subscriptionKey}>
          {groups.map((g) => (
            <Form.Dropdown.Item key={g.key} value={g.key} title={g.title} />
          ))}
        </Form.Dropdown>
      )}
      <Form.TextField
        title="Country / Server Name"
        placeholder="Germany"
        info="Country or server name as listed in your subscription."
        {...itemProps.name}
      />
      <Form.TextField
        title="Server Host"
        placeholder="de-01.example.com"
        info="Optional hostname or IP address for direct TCP ping tests."
        {...itemProps.host}
      />
      <Form.TextField title="Server Port" placeholder="443" {...itemProps.port} />
    </Form>
  );
}

export function isEntryActive(entry: CountryServerEntry, status: HappStatus | undefined): boolean {
  const active = status?.activeServer;
  if (!active) return false;
  if (
    entry.subscriptionId !== null &&
    entry.subscriptionId !== undefined &&
    active.subscriptionId !== null &&
    entry.subscriptionId !== active.subscriptionId
  ) {
    return false;
  }
  if (entry.host && active.host && entry.host.toLowerCase() === active.host.toLowerCase()) {
    return true;
  }
  if (active.name) {
    const activeClean = stripLeadingFlag(active.name).toLowerCase();
    const activeEn = normalizeServerNameToEnglish(active.name).toLowerCase();
    return activeClean === entry.name.toLowerCase() || activeEn === entry.nameEn.toLowerCase();
  }
  return false;
}

export default function CountriesCommand() {
  const [searchText, setSearchText] = useState("");
  const [selectedGroupKey, setSelectedGroupKey] = useState<string>("all");
  const [pingById, setPingById] = useState<Record<string, ServerTcpPingResult>>({});
  const [isPinging, setIsPinging] = useState(false);

  const { data, error, isLoading, revalidate } = useCachedPromise(
    async () => {
      const status = await getHappStatus();
      const catalog = await loadSubscriptionCatalog(status);
      return { status, ...catalog };
    },
    [],
    { keepPreviousData: true },
  );

  const status = data?.status;
  const groups = data?.groups ?? [];
  const presetCountries = data?.presetCountries ?? [];

  const visibleGroups = selectedGroupKey === "all" ? groups : groups.filter((g) => g.key === selectedGroupKey);

  const targetPresetGroup =
    (selectedGroupKey !== "all" ? groups.find((g) => g.key === selectedGroupKey) : undefined) ??
    groups.find((g) => g.subscriptionId === status?.activeServer?.subscriptionId) ??
    groups[0];

  async function handleSelectCountry(
    entry: CountryServerEntry,
    group?: SubscriptionGroup,
    overrideSubId?: number | null,
  ) {
    const targetSubId = overrideSubId !== undefined ? overrideSubId : entry.subscriptionId;
    const displayName = getEntryDisplayName(entry);
    const { primaryName, fallbackName } = resolveHappMatchNames(entry, group);

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Connecting to ${displayName}...`,
    });

    try {
      const updated = await switchHappServerAndConnect({
        name: primaryName,
        fallbackName,
        host: entry.host,
        port: entry.port,
        serverId: entry.serverId,
        subscriptionId: targetSubId,
        guid: entry.guid,
      });

      if (updated.activeServer) {
        await recordDiscoveredServer(updated.activeServer, updated.subscriptions);
      }
      await revalidate();

      const resolvedRaw = updated.activeServer?.name ? stripLeadingFlag(updated.activeServer.name) : null;
      const resolvedDisplay = resolvedRaw ? normalizeServerNameToEnglish(resolvedRaw) : displayName;

      const matched =
        !resolvedDisplay ||
        resolvedDisplay.toLowerCase().includes(entry.nameEn.toLowerCase()) ||
        entry.nameEn.toLowerCase().includes(resolvedDisplay.toLowerCase()) ||
        (Boolean(entry.host) && updated.activeServer?.host?.toLowerCase() === entry.host?.toLowerCase());

      if (updated.connected && matched) {
        toast.style = Toast.Style.Success;
        toast.title = `Connected: ${resolvedDisplay}`;
        toast.message = updated.activeServer?.host
          ? `${updated.activeServer.host}:${updated.activeServer.port ?? 443}`
          : undefined;
      } else if (!matched && resolvedDisplay) {
        toast.style = Toast.Style.Failure;
        toast.title = `"${displayName}" not found in selected subscription`;
        toast.message = `Happ stayed on "${resolvedDisplay}"`;
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = `Timed out waiting for ${resolvedDisplay} to connect`;
        toast.message = "Check Happ Desktop for connection status.";
      }
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = `Failed to switch to ${displayName}`;
      toast.message = err instanceof Error ? err.message : String(err);
    }
  }

  async function handlePingSingle(entry: CountryServerEntry) {
    const displayName = getEntryDisplayName(entry);
    if (!entry.host) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Host not discovered yet",
        message: "Connect to this country once in Happ (or import server JSON/links) to cache its host.",
      });
      return;
    }
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Pinging ${displayName}...`,
    });
    const currentStatus = await getHappStatus();
    const res = await measureServerTcpPing(entry.host, entry.port ?? 443, currentStatus);
    setPingById((prev) => ({ ...prev, [entry.id]: res }));
    toast.style = res.latencyMs !== null ? Toast.Style.Success : Toast.Style.Failure;
    toast.title =
      res.latencyMs !== null ? `${displayName}: ${res.latencyMs} ms` : `${displayName}: ${res.error ?? "Timeout"}`;
  }

  async function handlePingAllVisible() {
    const targets = visibleGroups.flatMap((g) => g.servers).filter((s) => Boolean(s.host));
    if (targets.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No server hosts available to ping",
        message: "Connect to countries once or import JSON/links from clipboard.",
      });
      return;
    }
    setIsPinging(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Testing ping across ${targets.length} countries...`,
    });
    try {
      const currentStatus = await getHappStatus();
      const { byId, fastest } = await pingAllServers(targets, currentStatus);
      setPingById((prev) => ({ ...prev, ...byId }));
      toast.style = Toast.Style.Success;
      toast.title = fastest
        ? `Fastest: ${fastest.server.flag} ${getEntryDisplayName(fastest.server)} (${fastest.latencyMs} ms)`
        : `Tested ${targets.length} servers`;
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Ping test failed";
      toast.message = err instanceof Error ? err.message : String(err);
    } finally {
      setIsPinging(false);
    }
  }

  async function handleImportClipboard(group: SubscriptionGroup | undefined) {
    const text = await Clipboard.readText();
    if (!text?.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Clipboard is empty",
      });
      return;
    }
    const count = await importServersFromClipboardText(
      text,
      group?.subscriptionId ?? null,
      group?.title ?? null,
      group?.key ?? null,
    );
    if (count === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No servers found in clipboard",
        message: "Copy Xray JSON ('Copy JSON' in Happ) or VLESS/VMess/Trojan/SS links first.",
      });
      return;
    }
    await revalidate();
    await showToast({
      style: Toast.Style.Success,
      title: `Imported ${count} server(s)`,
      message: group?.title,
    });
  }

  async function handleForceRefreshSubscriptions() {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Refreshing subscriptions...",
    });
    try {
      const currentStatus = await getHappStatus();
      await loadSubscriptionCatalog(currentStatus, { forceRefresh: true });
      await revalidate();
      toast.style = Toast.Style.Success;
      toast.title = "Subscriptions refreshed";
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Refresh failed";
      toast.message = err instanceof Error ? err.message : String(err);
    }
  }

  function renderCountryItem(entry: CountryServerEntry, group?: SubscriptionGroup) {
    const active = isEntryActive(entry, status);
    const pingRes = pingById[entry.id];
    const displayName = getEntryDisplayName(entry);

    const accessories: List.Item.Accessory[] = [];
    if (pingRes !== undefined) {
      accessories.push({
        tag: {
          value: formatPingValue(pingRes.latencyMs),
          color: getPingColor(pingRes.latencyMs),
        },
      });
    }
    if (active) {
      accessories.push({
        tag: {
          value: status?.connected ? "Connected" : "Selected",
          color: status?.connected ? Color.Green : Color.Blue,
        },
      });
    }

    const subtitleParts: string[] = [];
    if (entry.host) {
      subtitleParts.push(`${entry.host}:${entry.port ?? 443}`);
    } else if (entry.source === "preset" && targetPresetGroup) {
      subtitleParts.push(targetPresetGroup.title);
    }
    if (entry.protocol) {
      subtitleParts.push(entry.protocol);
    }

    const effectiveGroup = group ?? targetPresetGroup;
    const effectiveSubId = entry.subscriptionId ?? effectiveGroup?.subscriptionId ?? null;

    return (
      <List.Item
        key={`${effectiveGroup?.key ?? "preset"}:${entry.id}`}
        title={`${entry.flag}  ${displayName}`}
        subtitle={subtitleParts.join(" · ")}
        keywords={[entry.nameEn, entry.nameRu, entry.name, entry.host ?? "", effectiveGroup?.title ?? ""]}
        accessories={accessories}
        actions={
          <ActionPanel>
            <Action
              title="Select & Connect VPN"
              icon={Icon.Wifi}
              onAction={() => handleSelectCountry(entry, effectiveGroup, effectiveSubId)}
            />
            <Action
              title="Test Ping (All Countries)"
              icon={Icon.Bolt}
              shortcut={{
                macOS: { modifiers: ["cmd"], key: "p" },
                Windows: { modifiers: ["ctrl"], key: "p" },
              }}
              onAction={handlePingAllVisible}
            />
            {entry.host && (
              <Action
                title="Test Ping (This Server)"
                icon={Icon.Gauge}
                shortcut={{
                  macOS: { modifiers: ["cmd"], key: "t" },
                  Windows: { modifiers: ["ctrl"], key: "t" },
                }}
                onAction={() => handlePingSingle(entry)}
              />
            )}
            <Action.Push
              title="Add Custom Country / Server"
              icon={Icon.Plus}
              shortcut={Keyboard.Shortcut.Common.New}
              target={
                <AddCountryForm
                  groups={groups}
                  defaultSubId={effectiveSubId}
                  defaultGroupKey={effectiveGroup?.key}
                  onAdded={revalidate}
                />
              }
            />
            <Action
              title="Import Servers from Clipboard"
              icon={Icon.Clipboard}
              shortcut={{
                macOS: { modifiers: ["cmd"], key: "i" },
                Windows: { modifiers: ["ctrl"], key: "i" },
              }}
              onAction={() => handleImportClipboard(effectiveGroup)}
            />
            {(entry.source === "discovered" || entry.source === "custom") && !active && (
              <Action
                title="Remove from Saved List"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={async () => {
                  const confirmed = await confirmAlert({
                    title: `Remove "${displayName}"?`,
                    message: "This will remove the saved server entry from your local list.",
                    icon: Icon.Trash,
                    primaryAction: {
                      title: "Remove",
                      style: Alert.ActionStyle.Destructive,
                    },
                  });
                  if (confirmed) {
                    await removeSavedCountryServer(entry);
                    await revalidate();
                    await showToast({
                      style: Toast.Style.Success,
                      title: `Removed "${displayName}"`,
                    });
                  }
                }}
              />
            )}
            <Action
              title="Refresh Subscriptions"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={handleForceRefreshSubscriptions}
            />
          </ActionPanel>
        }
      />
    );
  }

  const trimmedQuery = searchText.trim();
  const allKnown = [...groups.flatMap((g) => g.servers), ...presetCountries];
  const exactMatchExists = allKnown.some(
    (item) =>
      item.name.toLowerCase() === trimmedQuery.toLowerCase() ||
      item.nameEn.toLowerCase() === trimmedQuery.toLowerCase() ||
      item.nameRu.toLowerCase() === trimmedQuery.toLowerCase(),
  );

  const normalizedQueryDisplay = trimmedQuery ? normalizeServerNameToEnglish(trimmedQuery) : "";

  return (
    <List
      filtering={true}
      isLoading={isLoading || isPinging}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search country or server across subscriptions..."
      searchBarAccessory={
        groups.length > 1 ? (
          <List.Dropdown tooltip="Filter by Subscription" value={selectedGroupKey} onChange={setSelectedGroupKey}>
            <List.Dropdown.Item title={`All Subscriptions (${groups.length})`} value="all" />
            <List.Dropdown.Section title="Subscriptions">
              {groups.map((g) => (
                <List.Dropdown.Item
                  key={g.key}
                  title={g.expectedCount ? `${g.title} (${g.expectedCount})` : g.title}
                  value={g.key}
                />
              ))}
            </List.Dropdown.Section>
          </List.Dropdown>
        ) : undefined
      }
    >
      {error && !data ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Failed to Load Countries"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {visibleGroups.map((group) => {
            const countLabel =
              group.expectedCount && group.expectedCount > group.servers.length
                ? `${group.servers.length} cached / ${group.expectedCount} in Happ`
                : `${group.servers.length} server${group.servers.length === 1 ? "" : "s"}`;

            return (
              <List.Section key={group.key} title={group.title} subtitle={countLabel}>
                {group.servers.map((srv) => renderCountryItem(srv, group))}
              </List.Section>
            );
          })}

          <List.Section
            title="Quick Country Presets"
            subtitle={targetPresetGroup ? targetPresetGroup.title : undefined}
          >
            {presetCountries.map((preset) => renderCountryItem(preset, targetPresetGroup))}
          </List.Section>

          {trimmedQuery.length > 0 && !exactMatchExists && (
            <List.Section title="Custom Match">
              <List.Item
                title={`${getCountryFlag(trimmedQuery)}  ${normalizedQueryDisplay}`}
                subtitle={targetPresetGroup ? targetPresetGroup.title : "Happ"}
                keywords={[trimmedQuery, normalizedQueryDisplay]}
                actions={
                  <ActionPanel>
                    <Action
                      title="Connect to Custom Country"
                      icon={Icon.Wifi}
                      onAction={() =>
                        handleSelectCountry(
                          withLocalizedNames({
                            id: `query:${trimmedQuery}`,
                            name: trimmedQuery,
                            flag: getCountryFlag(trimmedQuery),
                            subscriptionId: targetPresetGroup?.subscriptionId ?? null,
                            groupKey: targetPresetGroup?.key ?? null,
                            source: "preset",
                          }),
                          targetPresetGroup,
                          targetPresetGroup?.subscriptionId ?? null,
                        )
                      }
                    />
                  </ActionPanel>
                }
              />
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
