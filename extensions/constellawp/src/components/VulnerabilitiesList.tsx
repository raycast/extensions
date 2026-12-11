import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import type { ReactNode } from "react";
import { can, type Account } from "../accounts";
import { isApiError } from "../api/client";
import type { Site, Vulnerability } from "../api/types";
import { fetchVulnerabilitiesPage } from "../data";
import { describeError, showErrorToast } from "../errors";
import { Shortcuts } from "../shortcuts";
import { SEVERITIES, formatDateTime, severityOf, timeAgo } from "../site-status";
import { siteUpdatesUrl } from "../urls";
import SiteUpdatesList from "./SiteUpdatesList";

const PER_PAGE = 50;

const COMPONENT_LABELS: Record<string, string> = { plugin: "Plugin", theme: "Theme", core: "WordPress" };

function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*_{}[\]()#+\-.!|>])/g, "\\$1");
}

function componentName(finding: Vulnerability): string {
  if (finding.component.type === "core") return "WordPress";
  return finding.component.name ?? finding.component.slug ?? "Unknown component";
}

/**
 * The finding, with the notices its source's license asks every display to
 * show: they sit under each record, as in the dashboard.
 */
function detailMarkdown(finding: Vulnerability): string {
  const lines = [`## ${escapeMarkdown(finding.title ?? componentName(finding))}`, ""];
  if (finding.record_url) lines.push(`[Read the record on Wordfence Intelligence](${finding.record_url})`, "");
  const notices = finding.notices.filter((notice) => notice.notice || notice.license);
  if (notices.length > 0) {
    lines.push("---", "", "**Copyright and License**", "");
    for (const notice of notices) {
      if (notice.notice) lines.push(escapeMarkdown(notice.notice), "");
      if (notice.license) lines.push(escapeMarkdown(notice.license), "");
      if (notice.license_url) lines.push(`<${notice.license_url}>`, "");
    }
  }
  return lines.join("\n");
}

function FindingDetail({ finding }: { finding: Vulnerability }) {
  const severity = severityOf(finding.severity);
  return (
    <List.Item.Detail
      markdown={detailMarkdown(finding)}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.TagList title="Severity">
            <List.Item.Detail.Metadata.TagList.Item
              text={finding.score !== null ? `${severity.title} (${finding.score})` : severity.title}
              color={severity.color}
            />
          </List.Item.Detail.Metadata.TagList>
          {finding.cve && <List.Item.Detail.Metadata.Label title="CVE" text={finding.cve} />}
          <List.Item.Detail.Metadata.Label title="Site" text={finding.site.name} />
          <List.Item.Detail.Metadata.Label
            title={COMPONENT_LABELS[finding.component.type] ?? "Component"}
            text={componentName(finding)}
          />
          {finding.component.installed_version && (
            <List.Item.Detail.Metadata.Label title="Installed Version" text={finding.component.installed_version} />
          )}
          {finding.opened_at && (
            <List.Item.Detail.Metadata.Label title="Found" text={formatDateTime(finding.opened_at)} />
          )}
          {finding.resolved_at && (
            <List.Item.Detail.Metadata.Label title="Fixed" text={formatDateTime(finding.resolved_at)} />
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

interface Props {
  account: Account;
  /** Only this site's findings. */
  site?: Pick<Site, "id" | "name">;
  searchBarAccessory?: List.Props["searchBarAccessory"];
  children?: ReactNode;
}

/** Open vulnerabilities, by severity (raycast.md § 5.1, View Vulnerabilities). */
export default function VulnerabilitiesList({ account, site, searchBarAccessory, children }: Props) {
  const { data, isLoading, error, pagination, revalidate } = useCachedPromise(
    (accountId: string, siteId: string) =>
      async ({ cursor }: { cursor?: string | null }) => {
        const page = await fetchVulnerabilitiesPage(
          account,
          { site: siteId || undefined, status: "open", per_page: PER_PAGE },
          cursor,
        );
        return { data: page.data, hasMore: page.next !== null, cursor: page.next };
      },
    [account.id, site?.id ?? ""],
    {
      onError: (failure) => {
        // Not shown to this person: the empty view says so, no toast needed.
        if (!(isApiError(failure) && failure.status === 404)) {
          void showErrorToast(failure, account, "Couldn't Load Vulnerabilities");
        }
      },
    },
  );

  const hidden = isApiError(error) && error.status === 404;
  const failure = error && !hidden ? describeError(error) : undefined;
  const findings = data ?? [];

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={findings.length > 0}
      pagination={pagination}
      navigationTitle={site ? `Vulnerabilities of ${site.name}` : undefined}
      searchBarPlaceholder={site ? "Filter vulnerabilities…" : `Filter ${account.name} vulnerabilities…`}
      searchBarAccessory={searchBarAccessory}
    >
      {children}
      {!children && (
        <List.EmptyView
          icon={hidden || failure ? Icon.Warning : Icon.CheckCircle}
          title={hidden ? "Not Available" : failure ? failure.title : "No Known Vulnerabilities"}
          description={
            hidden
              ? "ConstellaWP doesn't show vulnerabilities to your role in this organization."
              : failure
                ? failure.message
                : "No open vulnerability is known in the plugins, themes and WordPress versions installed."
          }
          actions={
            <ActionPanel>
              <Action title="Reload Vulnerabilities" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}
      {SEVERITIES.map((severity) => {
        const group = findings.filter((finding) => severityOf(finding.severity).value === severity.value);
        if (group.length === 0) return null;
        return (
          <List.Section key={severity.value} title={severity.title} subtitle={String(group.length)}>
            {group.map((finding) => (
              <List.Item
                key={finding.id}
                icon={{ source: Icon.Bug, tintColor: severity.color }}
                title={componentName(finding)}
                subtitle={site ? (finding.component.installed_version ?? undefined) : finding.site.name}
                keywords={[finding.site.name, finding.title ?? "", finding.cve ?? "", finding.component.slug ?? ""]}
                accessories={finding.opened_at ? [{ text: timeAgo(finding.opened_at), tooltip: "Found" }] : undefined}
                detail={<FindingDetail finding={finding} />}
                actions={
                  <ActionPanel title={componentName(finding)}>
                    {finding.record_url && (
                      <Action.OpenInBrowser title="Open Record" icon={Icon.Document} url={finding.record_url} />
                    )}
                    <Action.OpenInBrowser
                      title="Open Updates in ConstellaWP"
                      icon={Icon.AppWindow}
                      url={siteUpdatesUrl(account, finding.site.id)}
                    />
                    {can(account, "updates:read") && (
                      <Action.Push
                        title="View Site Updates"
                        icon={Icon.ArrowUpCircle}
                        shortcut={Shortcuts.ViewUpdates}
                        target={<SiteUpdatesList account={account} site={finding.site} onChange={revalidate} />}
                      />
                    )}
                    {finding.cve && <Action.CopyToClipboard title="Copy CVE" content={finding.cve} />}
                    <ActionPanel.Section>
                      <Action
                        title="Reload Vulnerabilities"
                        icon={Icon.ArrowClockwise}
                        shortcut={Shortcuts.Reload}
                        onAction={revalidate}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}
