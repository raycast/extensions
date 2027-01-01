import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { can, type Account } from "./accounts";
import type { Site, SiteUpdates } from "./api/types";
import { withConstellaWP } from "./auth";
import AccountDropdown from "./components/AccountDropdown";
import { AccountProblemView, NoAccountView } from "./components/NoAccount";
import SiteUpdatesList, { UpdateRows } from "./components/SiteUpdatesList";
import UpdateConfirmation from "./components/UpdateConfirmation";
import { fetchSiteUpdates, fetchSites } from "./data";
import { describeError, showErrorToast } from "./errors";
import { useAccounts } from "./hooks/useAccounts";
import { Shortcuts } from "./shortcuts";
import { updatesBreakdown, updatesLabel } from "./site-status";
import { apiTokensUrl, displayDomain, siteUpdatesUrl } from "./urls";

/**
 * Up to this many sites, every site's updates are read at once (one request
 * each). Beyond, only the counts are, and a site's detail opens on demand:
 * the API allows 60 requests a minute per token.
 */
const DETAIL_LIMIT = 20;
const PARALLEL_READS = 4;

interface Fleet {
  sites: Site[];
  /** Pending updates by site id, for the sites whose detail was read. */
  details: Record<string, SiteUpdates>;
}

async function readFleet(account: Account): Promise<Fleet> {
  const sites = await fetchSites(account, { has_updates: true });
  const details: Record<string, SiteUpdates> = {};
  if (sites.length > DETAIL_LIMIT) return { sites, details };

  const queue = [...sites];
  const worker = async () => {
    for (let site = queue.shift(); site; site = queue.shift()) {
      try {
        details[site.id] = await fetchSiteUpdates(account, site.id);
      } catch {
        // That site shows its counts only, and opens its detail on demand.
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_READS }, worker));
  return { sites, details };
}

/** A site whose detail was not read: its counts, and a way to open it. */
function SiteRow({ account, site, onReload }: { account: Account; site: Site; onReload: () => void }) {
  return (
    <List.Item
      icon={site.busy ? { source: Icon.Clock, tintColor: Color.Blue } : Icon.Globe}
      title={site.name}
      subtitle={displayDomain(site)}
      keywords={[displayDomain(site), site.client?.name ?? ""]}
      accessories={[
        {
          tag: { value: updatesLabel(site.pending_updates) ?? "", color: Color.Orange },
          tooltip: updatesBreakdown(site.pending_updates),
        },
      ]}
      actions={
        <ActionPanel title={site.name}>
          <Action.Push
            title="View Updates"
            icon={Icon.List}
            target={<SiteUpdatesList account={account} site={site} onChange={onReload} />}
          />
          {can(account, "updates:run") && (
            <Action.Push
              title="Update Everything…"
              icon={Icon.ArrowUpCircle}
              shortcut={Shortcuts.UpdateEverything}
              target={<UpdateConfirmation account={account} site={site} selection={{ all: true }} onDone={onReload} />}
            />
          )}
          <Action.OpenInBrowser
            title="Open Updates in ConstellaWP"
            icon={Icon.AppWindow}
            url={siteUpdatesUrl(account, site.id)}
          />
          <Action title="Reload Updates" icon={Icon.ArrowClockwise} shortcut={Shortcuts.Reload} onAction={onReload} />
        </ActionPanel>
      }
    />
  );
}

function PendingUpdates() {
  const { accounts, account, isLoading: accountsLoading, select } = useAccounts();
  const usable = account && !account.problem && can(account, "updates:read") ? account : undefined;

  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (accountId: string) => {
      const current = accounts.find((candidate) => candidate.id === accountId);
      const empty: Fleet = { sites: [], details: {} };
      return current ? readFleet(current) : empty;
    },
    [usable?.id ?? ""],
    {
      execute: usable !== undefined,
      onError: (failure) => showErrorToast(failure, usable, "Couldn't Load Updates"),
    },
  );

  if (!accountsLoading && accounts.length === 0) return <NoAccountView />;

  const sites = usable ? (data?.sites ?? []) : [];
  const details = data?.details ?? {};
  const total = sites.reduce((sum, site) => sum + site.pending_updates.total, 0);
  const failure = error ? describeError(error) : undefined;

  return (
    <List
      isLoading={accountsLoading || isLoading}
      searchBarPlaceholder={
        total > 0 ? `Filter ${total} updates on ${sites.length} sites…` : `Filter ${account?.name ?? ""} updates…`
      }
      searchBarAccessory={
        accounts.length > 1 ? <AccountDropdown accounts={accounts} value={account?.id} onChange={select} /> : undefined
      }
    >
      {account?.problem ? (
        <AccountProblemView account={account} />
      ) : account && !can(account, "updates:read") ? (
        <List.EmptyView
          icon={Icon.Key}
          title="Missing Access"
          description={
            'This API token can\'t read updates. Create one with the "Read only" or "Read and maintenance" access.'
          }
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open API Tokens" url={apiTokensUrl(account)} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={failure ? Icon.Warning : Icon.CheckCircle}
          title={failure ? failure.title : "Everything Is Up to Date"}
          description={failure ? failure.message : "No site has an update waiting."}
          actions={
            <ActionPanel>
              <Action title="Reload Updates" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}
      {usable &&
        sites.map((site) => {
          const updates = details[site.id];
          if (!updates) return <SiteRow key={site.id} account={usable} site={site} onReload={revalidate} />;
          const subtitle = [
            updatesLabel(site.pending_updates),
            site.busy ? "busy" : undefined,
            updates.updates_unavailable ? `can't update now: ${updates.updates_unavailable}` : undefined,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <List.Section key={site.id} title={site.name} subtitle={subtitle}>
              <UpdateRows account={usable} site={site} updates={updates} reload={revalidate} />
            </List.Section>
          );
        })}
    </List>
  );
}

export default withConstellaWP(PendingUpdates);
