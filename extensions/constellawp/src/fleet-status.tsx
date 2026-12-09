// Fleet Status: what needs attention, in the menu bar (macOS only), from one
// call to /overview. Raycast runs it every 2 minutes once it has been opened,
// and after each action started from another command.
//
// The logo's color is the fleet's health as ConstellaWP computes it: red
// when a site is down, orange when one needs a look (disconnected, a critical
// or high vulnerability, a failed backup), and no color at all when all is
// well, so it does not catch the eye. Pending updates never color it: there
// can be new ones every hour.
//
// Once uptime is shown (overview.uptime not null), a site down for its
// visitors is the red line, and an agent that went quiet is only orange:
// its silence no longer proves an outage.

import { Color, Icon, LaunchType, MenuBarExtra, launchCommand, open, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { can } from "./accounts";
import type { HealthState, Overview } from "./api/types";
import { withConstellaWP } from "./auth";
import { fetchOverview } from "./data";
import { describeError } from "./errors";
import { useAccounts } from "./hooks/useAccounts";
import { plural, timeAgo } from "./site-status";
import { dashboardUrl } from "./urls";

type Target = "search-sites" | "pending-updates" | "activity" | "vulnerabilities";

/** The ConstellaWP mark, black on a light menu bar and white on a dark one. */
const LOGO = { light: "menu-bar-icon-light.svg", dark: "menu-bar-icon-dark.svg" };

function openCommand(name: Target, filter?: string) {
  return () =>
    launchCommand({ name, type: LaunchType.UserInitiated, context: filter ? { filter } : undefined }).catch(
      () => undefined,
    );
}

/** health.state, or, from a ConstellaWP that doesn't send it yet, orange when attention > 0. */
function healthState(overview: Overview): HealthState {
  if (overview.health) return overview.health.state;
  return overview.attention > 0 ? "warning" : "ok";
}

/** How many sites the state is about: shown next to the logo. */
function flaggedSites(overview: Overview): number {
  return overview.health ? overview.health.sites : overview.attention;
}

const LOGO_TINT: Record<HealthState, Color | undefined> = {
  down: Color.Red,
  warning: Color.Orange,
  ok: undefined,
};

/** Reasons this version names itself; any other one gets a generic line. */
const KNOWN_REASONS = new Set(["uptime_down", "offline", "disconnected", "vulnerable", "backup_failed"]);

/** "certificate_expiring" → "Certificate expiring" */
function reasonLabel(reason: string): string {
  const words = reason.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "1 critical, 2 high" across the severities with findings. */
function severityText(vulnerabilities: NonNullable<Overview["vulnerabilities"]>): string | undefined {
  const parts = (["critical", "high", "medium", "low"] as const)
    .filter((severity) => (vulnerabilities[severity] ?? 0) > 0)
    .map((severity) => `${vulnerabilities[severity]} ${severity}`);
  return parts.length > 0 ? parts.join(", ") : undefined;
}

function FleetStatus() {
  const { account, isLoading: accountsLoading } = useAccounts();
  const usable = account && !account.problem && can(account, "sites:read") ? account : undefined;

  const { data, isLoading, error, revalidate } = useCachedPromise(
    // The default account only: the menu bar has no account switch.
    (accountId: string) => (usable && usable.id === accountId ? fetchOverview(usable) : Promise.resolve(undefined)),
    [usable?.id ?? ""],
    {
      execute: usable !== undefined,
      keepPreviousData: true,
      // No toast from the menu bar: the menu says what went wrong.
      onError: () => undefined,
    },
  );

  const state = data ? healthState(data) : "ok";
  const flagged = data && state !== "ok" ? flaggedSites(data) : 0;
  const loading = accountsLoading || isLoading;

  if (!account) {
    return (
      <MenuBarExtra icon={{ source: LOGO }} isLoading={loading} tooltip="ConstellaWP">
        {!accountsLoading && (
          <MenuBarExtra.Item title="Connect Your ConstellaWP Account…" onAction={openExtensionPreferences} />
        )}
      </MenuBarExtra>
    );
  }

  const uptimeShown = data?.uptime != null;
  const uptimeDown = data?.health?.reasons.uptime_down ?? data?.uptime?.down ?? 0;
  const down = data ? uptimeDown + data.sites.offline + data.sites.disconnected : 0;
  const severities = data?.vulnerabilities ? severityText(data.vulnerabilities) : undefined;
  const seriousFindings = (data?.vulnerabilities?.critical ?? 0) + (data?.vulnerabilities?.high ?? 0);
  const backupFailed = data?.health?.reasons.backup_failed ?? 0;
  const otherReasons = Object.entries(data?.health?.reasons ?? {}).filter(
    ([reason, sites]) => !KNOWN_REASONS.has(reason) && sites > 0,
  );

  return (
    <MenuBarExtra
      icon={{ source: LOGO, tintColor: LOGO_TINT[state] }}
      title={flagged > 0 ? String(flagged) : undefined}
      tooltip={
        flagged > 0
          ? `ConstellaWP: ${plural(flagged, "site needs", "sites need")} a look`
          : data
            ? "ConstellaWP: all good"
            : "ConstellaWP"
      }
      isLoading={loading}
    >
      {error && (
        <MenuBarExtra.Section title={account.name}>
          <MenuBarExtra.Item
            icon={{ source: Icon.Warning, tintColor: Color.Orange }}
            title={describeError(error).title}
            tooltip={describeError(error).message}
            onAction={revalidate}
          />
        </MenuBarExtra.Section>
      )}
      {account.problem && (
        <MenuBarExtra.Item
          icon={{ source: Icon.Warning, tintColor: Color.Orange }}
          title="Check Your ConstellaWP Account"
          tooltip={account.problem}
          onAction={openExtensionPreferences}
        />
      )}
      {data && (
        <MenuBarExtra.Section title={account.name}>
          {uptimeDown > 0 && (
            <MenuBarExtra.Item
              icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
              title={`${plural(uptimeDown, "site", "sites")} down`}
              tooltip="Confirmed by ConstellaWP's uptime checks from two places"
              onAction={openCommand("search-sites")}
            />
          )}
          {data.sites.offline > 0 &&
            (uptimeShown ? (
              <MenuBarExtra.Item
                icon={{ source: Icon.Warning, tintColor: Color.Orange }}
                title={`${plural(data.sites.offline, "site", "sites")} not heard from in 24 hours`}
                tooltip="The ConstellaWP agent went quiet; uptime checks say whether visitors are affected"
                onAction={openCommand("search-sites", "down")}
              />
            ) : (
              <MenuBarExtra.Item
                icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
                title={`${plural(data.sites.offline, "site", "sites")} offline`}
                onAction={openCommand("search-sites", "down")}
              />
            ))}
          {data.sites.disconnected > 0 && (
            <MenuBarExtra.Item
              icon={{ source: Icon.WifiDisabled, tintColor: Color.Orange }}
              title={`${plural(data.sites.disconnected, "site", "sites")} disconnected`}
              onAction={openCommand("search-sites", "down")}
            />
          )}
          {down === 0 && (
            <MenuBarExtra.Item
              icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
              title={data.sites.total === 1 ? "The site is up" : `All ${data.sites.total} sites up`}
              tooltip={
                data.sites.unreachable > 0
                  ? `${plural(data.sites.unreachable, "local site", "local sites")} not answering`
                  : undefined
              }
              onAction={openCommand("search-sites")}
            />
          )}
          {severities && (
            <MenuBarExtra.Item
              icon={{ source: Icon.Bug, tintColor: seriousFindings > 0 ? Color.Orange : undefined }}
              title={`Vulnerabilities: ${severities}`}
              onAction={openCommand("vulnerabilities")}
            />
          )}
          {backupFailed > 0 && (
            <MenuBarExtra.Item
              icon={{ source: Icon.Warning, tintColor: Color.Orange }}
              title={`Last backup failed on ${plural(backupFailed, "site", "sites")}`}
              onAction={openCommand("activity")}
            />
          )}
          {otherReasons.map(([reason, sites]) => (
            <MenuBarExtra.Item
              key={reason}
              icon={{ source: Icon.Warning, tintColor: Color.Orange }}
              title={`${reasonLabel(reason)}: ${plural(sites, "site", "sites")}`}
              onAction={openCommand("search-sites")}
            />
          ))}
          {data.pending_updates.total > 0 && (
            <MenuBarExtra.Item
              icon={Icon.ArrowUpCircle}
              title={`${plural(data.pending_updates.total, "update", "updates")} on ${plural(data.pending_updates.sites, "site", "sites")}`}
              onAction={openCommand("pending-updates")}
            />
          )}
          {data.agent_updates > 0 && (
            <MenuBarExtra.Item
              icon={Icon.ArrowUpCircle}
              title={`${plural(data.agent_updates, "agent update", "agent updates")} available`}
              onAction={openCommand("search-sites")}
            />
          )}
          {data.jobs.failed_last_24h > 0 && (
            <MenuBarExtra.Item
              icon={Icon.XMarkCircle}
              title={`${plural(data.jobs.failed_last_24h, "job", "jobs")} failed in 24 hours`}
              onAction={openCommand("activity")}
            />
          )}
          {data.jobs.running > 0 && (
            <MenuBarExtra.Item
              icon={{ source: Icon.Clock, tintColor: Color.Blue }}
              title={`${plural(data.jobs.running, "job", "jobs")} running`}
              onAction={openCommand("activity")}
            />
          )}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Search Sites" icon={Icon.MagnifyingGlass} onAction={openCommand("search-sites")} />
        <MenuBarExtra.Item title="Open Dashboard" icon={Icon.AppWindow} onAction={() => open(dashboardUrl(account))} />
        <MenuBarExtra.Item
          title="Refresh"
          icon={Icon.ArrowClockwise}
          subtitle={data ? `Updated ${timeAgo(data.generated_at)}` : undefined}
          onAction={revalidate}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}

export default withConstellaWP(FleetStatus);
