import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useState } from "react";
import { DroppyGate } from "./components/DroppyGate";
import { failedWithoutData, LoadFailure } from "./components/LoadFailure";
import { asDroppyError, openDroppyLink, tool } from "./lib/droppy";
import { withToast } from "./lib/feedback";
import { useDroppyTool } from "./lib/hooks";
import { formatBytes, formatFullDate, parseDate, plural } from "./lib/format";
import { DropletArt, dropletIcon, dropletMediaMarkdown, useDropletArt } from "./lib/droplet-art";
import { DroppyBlue, DroppyIcon, Muted } from "./lib/theme";

type DropletAction = {
  id: string;
  title: string;
  kind: "shortcut" | "tool";
  takes_arguments: boolean;
  destructive?: boolean;
};

type Droplet = {
  id: string;
  name: string;
  kind: "built_in" | "store" | "local";
  summary: string;
  category?: string;
  enabled: boolean;
  installed: boolean;
  running?: boolean;
  version?: string;
  update_available?: boolean;
  available_version?: string;
  made_by_droppy: boolean;
  awaiting_restart: boolean;
  creator_name?: string;
  unavailable_reason?: string;
  not_running_reason?: string;
  actions: DropletAction[];
};

type DropletList = { total: number; droplets: Droplet[] };

type StoreItem = {
  id: string;
  name: string;
  kind: "store" | "built_in";
  summary: string;
  version?: string;
  creator_name?: string;
  made_by_droppy: boolean;
  category?: string;
  capabilities?: string[];
  installed: boolean;
  update_available?: boolean;
  incompatible_reason?: string;
};

type StoreSearch = {
  total: number;
  items: StoreItem[];
  catalog: { available: boolean; listings: number; error?: string };
};

type DropletDetails = {
  id: string;
  name: string;
  summary?: string;
  description?: string | null;
  release_notes?: string | null;
  features?: string[];
  version?: string;
  installed_version?: string;
  creator_name?: string;
  made_by_droppy?: boolean;
  category?: string;
  capabilities?: string[];
  keywords?: string[];
  screenshots?: string[];
  size_bytes?: number;
  published_at?: string;
  source_url?: string;
  license?: string;
  incompatible_reason?: string;
  unavailable_reason?: string;
};

type SetEnabledResult = { id: string; enabled: boolean; changed: boolean; note?: string; not_running_reason?: string };
type InstallResult = { id: string; version: string; awaiting_restart?: boolean };

function openInDroppy(id: string) {
  return openDroppyLink(`store/${id}`);
}

/** Capability ids such as `network` or `screen-recording`, as words. */
function capabilityTitle(capability: string): string {
  const words = capability.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function makerName(details: { creator_name?: string; made_by_droppy?: boolean }): string | undefined {
  return details.creator_name ?? (details.made_by_droppy ? "Droppy" : undefined);
}

const KIND_LABEL: Record<string, string> = { built_in: "Built In", store: "Droplet Store", local: "Local" };

/**
 * The whole detail as Markdown, without a metadata panel: Raycast gives a
 * metadata panel a fixed share of the pane, which cut the description short
 * above a half-empty box. The facts go in one line under the name instead.
 */
function detailMarkdown(
  item: Droplet | StoreItem,
  details: DropletDetails | undefined,
  art: DropletArt | undefined,
): string {
  const parts: string[] = [];
  // The Droplet Store's own capture first: the droplet at work.
  const screenshot = details?.screenshots?.[0];
  const hero = screenshot
    ? `![${item.name}](${screenshot}${screenshot.includes("?") ? "" : "?raycast-height=190"})`
    : dropletMediaMarkdown(item.id, art, 190);
  if (hero) parts.push(hero);
  parts.push(`## ${item.name}`);

  const status = "enabled" in item ? (item.enabled ? "On" : "Off") : "Not installed";
  const maker = makerName(details ?? item);
  const category = details?.category ?? item.category;
  const version = details?.version ?? item.version;
  const facts = [
    `**${status}**`,
    maker ? `Made by ${maker}` : undefined,
    category ? capabilityTitle(category) : undefined,
    KIND_LABEL[item.kind],
    version ? `Version ${version}` : undefined,
    details?.size_bytes ? formatBytes(details.size_bytes) : undefined,
  ].filter(Boolean);
  parts.push(facts.join("  ·  "));

  const blocker =
    details?.incompatible_reason ??
    details?.unavailable_reason ??
    ("unavailable_reason" in item ? item.unavailable_reason : undefined);
  if (blocker) parts.push(`> ${blocker}`);
  const oneLiner = details?.summary || item.summary;
  const description = details?.description?.trim();
  if (description) parts.push(description);
  else if (oneLiner) parts.push(oneLiner);
  if (details?.features?.length) parts.push(details.features.map((feature) => `- ${feature}`).join("\n"));
  const capabilities = details?.capabilities ?? ("capabilities" in item ? item.capabilities : undefined) ?? [];
  if (capabilities.length > 0) parts.push(`**Permissions:** ${capabilities.map(capabilityTitle).join(", ")}`);
  if (details?.release_notes?.trim()) parts.push(`### What's New\n\n${details.release_notes.trim()}`);
  const published = parseDate(details?.published_at);
  const footer = [
    published ? `Published ${formatFullDate(published)}` : undefined,
    details?.license ? `${details.license} license` : undefined,
    details?.source_url ? `[View Source](${details.source_url})` : undefined,
  ].filter(Boolean);
  if (footer.length > 0) parts.push(footer.join("  ·  "));
  return parts.join("\n\n");
}

export default function Command() {
  return (
    <DroppyGate scopes={["droplets"]} kind="list">
      <DropletManager />
    </DroppyGate>
  );
}

function DropletManager() {
  const [searchText, setSearchText] = useState("");
  const [selectedID, setSelectedID] = useState<string | null>(null);
  const query = searchText.trim();

  const installed = useDroppyTool<DropletList>("droplets_list", {});
  // A failed read with nothing cached says so, instead of "No Droplets Yet".
  const failed = failedWithoutData(installed.error, installed.data !== undefined);
  const art = useDropletArt();
  const store = useDroppyTool<StoreSearch>(
    "droplets_store_search",
    { query, kind: "store", limit: 30 },
    { execute: query.length > 0, quiet: true, keepPreviousData: false },
  );

  const droplets = [...(installed.data?.droplets ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  const needle = query.toLowerCase();
  const matchingInstalled = droplets.filter(
    (droplet) =>
      !needle ||
      droplet.name.toLowerCase().includes(needle) ||
      droplet.summary.toLowerCase().includes(needle) ||
      (droplet.category ?? "").toLowerCase().includes(needle),
  );
  const installedIDs = new Set(droplets.map((droplet) => droplet.id.toLowerCase()));
  const storeItems = query
    ? (store.data?.items ?? []).filter((item) => !item.installed && !installedIDs.has(item.id.toLowerCase()))
    : [];

  const activeID = selectedID ?? matchingInstalled[0]?.id ?? storeItems[0]?.id ?? null;
  const details = useDroppyTool<DropletDetails>(
    "droplets_store_details",
    { id: activeID ?? "" },
    { execute: activeID !== null, quiet: true },
  );
  const currentDetails = details.data && details.data.id === activeID ? details.data : undefined;

  function refreshAll() {
    installed.revalidate();
    if (query) store.revalidate();
    if (activeID) details.revalidate();
  }

  async function setEnabled(droplet: Droplet, enabled: boolean) {
    await withToast(
      {
        working: enabled ? `Turning On ${droplet.name}` : `Turning Off ${droplet.name}`,
        done: (result: SetEnabledResult) =>
          result.enabled === enabled
            ? `${droplet.name} Is ${enabled ? "On" : "Off"}`
            : `Droppy Is Still Setting Up ${droplet.name}`,
      },
      () =>
        installed.mutate(
          tool<SetEnabledResult>("droplets_set_enabled", { id: droplet.id, enabled }, { timeoutMs: 200_000 }),
          {
            optimisticUpdate: (list) =>
              list && {
                ...list,
                droplets: list.droplets.map((item) => (item.id === droplet.id ? { ...item, enabled } : item)),
              },
          },
        ),
    );
    installed.revalidate();
  }

  async function install(id: string, name: string, isUpdate: boolean) {
    const result = await withToast(
      {
        working: isUpdate ? `Updating ${name}` : `Installing ${name}`,
        done: (r: InstallResult) =>
          r.awaiting_restart ? `${name} Updates When Droppy Restarts` : `${isUpdate ? "Updated" : "Installed"} ${name}`,
        asksInDroppy: true,
      },
      () => tool<InstallResult>("droplets_install", { id }, { timeoutMs: 330_000 }),
    );
    if (result) refreshAll();
  }

  async function remove(droplet: Droplet) {
    await withToast({ working: `Removing ${droplet.name}`, done: `Removed ${droplet.name}`, asksInDroppy: true }, () =>
      installed.mutate(tool("droplets_uninstall", { id: droplet.id }, { timeoutMs: 200_000 }), {
        optimisticUpdate: (list) =>
          list && { ...list, total: list.total - 1, droplets: list.droplets.filter((item) => item.id !== droplet.id) },
      }),
    );
  }

  async function runAction(droplet: Droplet, action: DropletAction) {
    await withToast(
      {
        working: `Running ${action.title}`,
        done: `Ran ${action.title}`,
        asksInDroppy: action.kind === "shortcut" || action.destructive,
      },
      () =>
        tool(
          "droplet_run_action",
          { droplet_id: droplet.id, action_id: action.id, kind: action.kind },
          { timeoutMs: 200_000 },
        ),
    );
  }

  const refreshAction = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={refreshAll}
    />
  );

  function installedItem(droplet: Droplet) {
    const isActive = activeID === droplet.id;
    const accessories: List.Item.Accessory[] = [];
    if (droplet.update_available) {
      accessories.push({
        tag: { value: "Update", color: DroppyBlue },
        tooltip: droplet.available_version
          ? `Version ${droplet.available_version} is available`
          : "An update is available",
      });
    }
    if (droplet.awaiting_restart) {
      accessories.push({
        icon: { source: Icon.ArrowClockwise, tintColor: Color.Orange },
        tooltip: "Updates when Droppy restarts",
      });
    }
    if (droplet.unavailable_reason) {
      accessories.push({ tag: { value: "Unavailable", color: Color.Orange }, tooltip: droplet.unavailable_reason });
    } else if (droplet.enabled && droplet.running === false) {
      accessories.push({
        tag: { value: "Not Running", color: Color.Orange },
        tooltip: droplet.not_running_reason ?? "Switched on but not running",
      });
    } else {
      accessories.push({
        tag: { value: droplet.enabled ? "On" : "Off", color: droplet.enabled ? Color.Green : Muted },
        tooltip: droplet.enabled ? "Switched on" : "Switched off",
      });
    }
    const runnable = droplet.enabled ? droplet.actions.filter((action) => !action.takes_arguments) : [];
    return (
      <List.Item
        key={droplet.id}
        id={droplet.id}
        title={droplet.name}
        icon={dropletIcon(droplet.id, art, droplet.enabled)}
        keywords={[droplet.summary, droplet.category ?? ""]}
        accessories={accessories}
        detail={
          <List.Item.Detail
            isLoading={isActive && details.isLoading && !currentDetails}
            markdown={detailMarkdown(droplet, isActive ? currentDetails : undefined, art)}
          />
        }
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              {droplet.enabled ? (
                <Action title="Turn off Droplet" icon={Icon.Power} onAction={() => setEnabled(droplet, false)} />
              ) : (
                <Action title="Turn on Droplet" icon={Icon.Power} onAction={() => setEnabled(droplet, true)} />
              )}
              <Action title="Open in Droppy" icon={DroppyIcon} onAction={() => openInDroppy(droplet.id)} />
              {droplet.update_available ? (
                <Action
                  title="Update Droplet"
                  icon={Icon.Download}
                  shortcut={{ modifiers: ["cmd"], key: "u" }}
                  onAction={() => install(droplet.id, droplet.name, true)}
                />
              ) : null}
            </ActionPanel.Section>
            {runnable.length > 0 ? (
              <ActionPanel.Section>
                <ActionPanel.Submenu
                  title="Run Action"
                  icon={Icon.Play}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                >
                  {runnable.map((action) => (
                    <Action
                      key={`${action.kind}-${action.id}`}
                      title={action.title}
                      icon={action.destructive ? { source: Icon.Warning, tintColor: Color.Orange } : Icon.Play}
                      style={action.destructive ? Action.Style.Destructive : undefined}
                      onAction={() => runAction(droplet, action)}
                    />
                  ))}
                </ActionPanel.Submenu>
              </ActionPanel.Section>
            ) : null}
            <ActionPanel.Section>{refreshAction}</ActionPanel.Section>
            {droplet.kind !== "built_in" ? (
              <ActionPanel.Section>
                <Action
                  title="Remove Droplet"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => remove(droplet)}
                />
              </ActionPanel.Section>
            ) : null}
          </ActionPanel>
        }
      />
    );
  }

  function storeItem(item: StoreItem) {
    const isActive = activeID === item.id;
    const maker = makerName(item);
    return (
      <List.Item
        key={`store-${item.id}`}
        id={item.id}
        title={item.name}
        icon={dropletIcon(item.id, art)}
        accessories={
          item.incompatible_reason
            ? [{ tag: { value: "Can't Run Here", color: Color.Orange }, tooltip: item.incompatible_reason }]
            : maker
              ? [{ text: maker, tooltip: `Made by ${maker}` }]
              : []
        }
        detail={
          <List.Item.Detail
            isLoading={isActive && details.isLoading && !currentDetails}
            markdown={detailMarkdown(item, isActive ? currentDetails : undefined, art)}
          />
        }
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              <Action
                title="Install Droplet"
                icon={Icon.Download}
                onAction={() => install(item.id, item.name, false)}
              />
              <Action title="Open in Droppy" icon={DroppyIcon} onAction={() => openInDroppy(item.id)} />
            </ActionPanel.Section>
            <ActionPanel.Section>{refreshAction}</ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  const storeUnavailable = query && store.data && !store.data.catalog.available;

  return (
    <List
      isLoading={installed.isLoading || (query.length > 0 && store.isLoading)}
      isShowingDetail={matchingInstalled.length + storeItems.length > 0}
      filtering={false}
      throttle
      searchText={searchText}
      onSearchTextChange={setSearchText}
      onSelectionChange={(id) => setSelectedID(id)}
      searchBarPlaceholder="Search droplets and the Droplet Store"
    >
      <List.Section title="Installed" subtitle={plural(matchingInstalled.length, "droplet")}>
        {matchingInstalled.map(installedItem)}
      </List.Section>
      {storeItems.length > 0 ? (
        <List.Section title="Droplet Store" subtitle={plural(store.data?.total ?? storeItems.length, "result")}>
          {storeItems.map(storeItem)}
        </List.Section>
      ) : null}
      {failed ? (
        <LoadFailure error={installed.error} onRetry={refreshAll} title="Couldn't Load Your Droplets" />
      ) : (
        <List.EmptyView
          icon={DroppyIcon}
          title={query ? "No Matching Droplets" : "No Droplets Yet"}
          description={
            query && store.error && !store.data
              ? `Couldn't search the Droplet Store: ${asDroppyError(store.error).message}`
              : storeUnavailable
                ? "This copy of Droppy does not download droplets from the Store."
                : store.data?.catalog.error
                  ? `The Droplet Store could not be reached: ${store.data.catalog.error}`
                  : "Try another name, or browse the Droplet Store in Droppy."
          }
          actions={
            <ActionPanel>
              <Action title="Open Droplet Store" icon={DroppyIcon} onAction={() => openDroppyLink("store")} />
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refreshAll} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
