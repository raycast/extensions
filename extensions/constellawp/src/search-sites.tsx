import { Action, ActionPanel, Color, Icon, List, type LaunchProps } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import type { Account } from "./accounts";
import type { Site } from "./api/types";
import { withConstellaWP } from "./auth";
import AccountDropdown from "./components/AccountDropdown";
import { AccountProblemView, NoAccountView } from "./components/NoAccount";
import SiteActions from "./components/SiteActions";
import { fetchSites, normalizeSite } from "./data";
import { describeError, showErrorToast } from "./errors";
import { useAccounts } from "./hooks/useAccounts";
import { Shortcuts } from "./shortcuts";
import { ENVIRONMENT_LABELS, statusIcon, updatesBreakdown, updatesLabel, vulnerabilitiesLabel } from "./site-status";
import { apiTokensUrl, dashboardUrl, displayDomain } from "./urls";

const ALL = "all";
const WITH_UPDATES = "updates";
const VULNERABLE = "vulnerable";
const DOWN = "down";
const CLIENT = "client:";
const NO_CLIENT = "client:none";

function matches(site: Site, filter: string): boolean {
  switch (filter) {
    case ALL:
      return true;
    case WITH_UPDATES:
      return site.pending_updates.total > 0;
    case VULNERABLE:
      return (site.open_vulnerabilities ?? 0) > 0;
    case DOWN:
      return site.connection_state === "offline" || site.connection_state === "disconnected";
    case NO_CLIENT:
      return site.client === null;
    default:
      return site.client?.id === filter.slice(CLIENT.length);
  }
}

function accessories(site: Site, showClient: boolean): List.Item.Accessory[] {
  const items: List.Item.Accessory[] = [];

  const updates = updatesLabel(site.pending_updates);
  if (updates) {
    items.push({ tag: { value: updates, color: Color.Orange }, tooltip: updatesBreakdown(site.pending_updates) });
  }

  const vulnerabilities = vulnerabilitiesLabel(site.open_vulnerabilities);
  if (vulnerabilities)
    items.push({ tag: { value: vulnerabilities, color: Color.Red }, tooltip: "Open vulnerabilities" });

  if (site.read_only) items.push({ icon: Icon.Lock, tooltip: "Read-only: beyond what your plan covers" });

  // Production is the rule: only the other environments are labeled.
  const environment =
    site.environment && site.environment !== "production" ? ENVIRONMENT_LABELS[site.environment] : undefined;
  if (environment) items.push({ tag: environment, tooltip: "Environment" });

  const [first, ...rest] = site.tags;
  if (first) items.push({ tag: { value: first.name, color: first.color ?? Color.SecondaryText } });
  if (rest.length > 0) items.push({ tag: `+${rest.length}`, tooltip: rest.map((tag) => tag.name).join(", ") });

  if (showClient && site.client) items.push({ icon: Icon.Person, text: site.client.name, tooltip: "Client" });

  return items;
}

/** Words to search on: the name is the title, the rest goes here. */
function keywords(site: Site): string[] {
  const domain = displayDomain(site);
  return [
    domain,
    ...domain.split(/[.\-/]/),
    ...(site.client ? [site.client.name, ...site.client.name.split(/\s+/)] : []),
    ...site.tags.map((tag) => tag.name),
    ...(site.environment ? [site.environment] : []),
  ].filter((word) => word !== "");
}

const FILTERS = [ALL, WITH_UPDATES, VULNERABLE, DOWN];

/** Fleet Status opens this command with a filter: `down` for the sites offline or disconnected. */
function SearchSites({ launchContext }: LaunchProps<{ launchContext?: { filter?: string } }>) {
  const { accounts, account, isLoading: accountsLoading, select } = useAccounts();
  const asked = launchContext?.filter;
  const [filter, setFilter] = useState<string>(asked && FILTERS.includes(asked) ? asked : ALL);
  const usable = account && !account.problem ? account : undefined;

  // keepPreviousData stays off: switching accounts must never show the
  // previous account's sites under the new one. Each account has its own cache
  // entry, so a list opens from cache and refreshes behind.
  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (accountId: string) => {
      const current = accounts.find((candidate) => candidate.id === accountId);
      return current ? fetchSites(current) : [];
    },
    [usable?.id ?? ""],
    {
      execute: usable !== undefined,
      onError: (failure) => showErrorToast(failure, usable, "Couldn't Load Sites"),
    },
  );

  // The cache may hold sites from an earlier version of the extension: complete them.
  const sites = useMemo((): Site[] => {
    const cached: Site[] = data ?? [];
    return usable ? cached.map((site) => normalizeSite(site, usable)) : [];
  }, [data, usable?.host]);
  const clients = useMemo(() => {
    const byId = new Map<string, string>();
    for (const site of sites) if (site.client) byId.set(site.client.id, site.client.name);
    return [...byId.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [sites]);

  if (!accountsLoading && accounts.length === 0) return <NoAccountView />;

  // With several accounts the dropdown picks the account, and every site shows.
  const active = accounts.length > 1 ? ALL : filter;
  const filtered = sites.filter((site) => matches(site, active));

  const searchBarAccessory =
    accounts.length > 1 ? (
      <AccountDropdown accounts={accounts} value={account?.id} onChange={select} />
    ) : (
      <List.Dropdown tooltip="Filter Sites" value={filter} onChange={setFilter}>
        <List.Dropdown.Section>
          <List.Dropdown.Item title="All Sites" value={ALL} icon={Icon.Globe} />
          <List.Dropdown.Item title="With Updates" value={WITH_UPDATES} icon={Icon.ArrowUpCircle} />
          <List.Dropdown.Item title="With Vulnerabilities" value={VULNERABLE} icon={Icon.Bug} />
          <List.Dropdown.Item title="Offline or Disconnected" value={DOWN} icon={Icon.XMarkCircle} />
        </List.Dropdown.Section>
        {clients.length > 0 && (
          <List.Dropdown.Section title="Clients">
            {clients.map(([id, name]) => (
              <List.Dropdown.Item key={id} title={name} value={`${CLIENT}${id}`} icon={Icon.Person} />
            ))}
            <List.Dropdown.Item title="No Client" value={NO_CLIENT} icon={Icon.Circle} />
          </List.Dropdown.Section>
        )}
      </List.Dropdown>
    );

  return (
    <List
      isLoading={accountsLoading || isLoading}
      searchBarPlaceholder={`Search ${account?.name ?? "ConstellaWP"} sites…`}
      searchBarAccessory={searchBarAccessory}
    >
      {account?.problem ? (
        <AccountProblemView account={account} />
      ) : (
        account &&
        (error || !isLoading) && (
          <EmptyState account={account} error={error} filtered={sites.length > 0} onReload={revalidate} />
        )
      )}
      {usable &&
        filtered.map((site) => (
          <List.Item
            key={site.id}
            icon={statusIcon(site)}
            title={site.name}
            subtitle={displayDomain(site)}
            keywords={keywords(site)}
            accessories={accessories(site, !active.startsWith(CLIENT))}
            actions={<SiteActions account={usable} site={site} sites={sites} onReload={revalidate} />}
          />
        ))}
    </List>
  );
}

function EmptyState({
  account,
  error,
  filtered,
  onReload,
}: {
  account: Account;
  error?: Error;
  filtered: boolean;
  onReload: () => void;
}) {
  const failure = error ? describeError(error) : undefined;
  const title = failure ? failure.title : filtered ? "No Matching Sites" : "No Sites";
  const description = failure
    ? failure.message
    : filtered
      ? "No site matches this filter."
      : "Connect a WordPress site in ConstellaWP to see it here.";

  return (
    <List.EmptyView
      icon={failure ? Icon.Warning : Icon.Globe}
      title={title}
      description={description}
      actions={
        <ActionPanel>
          {failure ? (
            <Action title="Reload Sites" icon={Icon.ArrowClockwise} onAction={onReload} />
          ) : (
            <Action.OpenInBrowser title="Open ConstellaWP" icon={Icon.AppWindow} url={dashboardUrl(account)} />
          )}
          {failure ? (
            <Action.OpenInBrowser
              title="Open API Tokens"
              url={apiTokensUrl(account)}
              shortcut={Shortcuts.OpenApiTokens}
            />
          ) : (
            <Action title="Reload Sites" icon={Icon.ArrowClockwise} shortcut={Shortcuts.Reload} onAction={onReload} />
          )}
        </ActionPanel>
      }
    />
  );
}

export default withConstellaWP(SearchSites);
