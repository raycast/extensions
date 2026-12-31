import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import {
  ConnectionActions,
  ConnectionForm,
  connectionProblem,
  ErrorView,
  NoAccountsView,
  QUIET,
  REAUTHORIZE_NOTE,
  useAccountSelection,
} from "./components";
import {
  getWebAnalytics,
  listWebAnalyticsSites,
  openMFlare,
  WebAnalyticsBreakdown,
  WebAnalyticsPeriod,
  WebAnalyticsRank,
  WebAnalyticsReport,
  WebAnalyticsSite,
  WebVitals,
} from "./mflare";

const PERIODS: { value: WebAnalyticsPeriod; title: string }[] = [
  { value: "day", title: "24h" },
  { value: "week", title: "7d" },
  { value: "month", title: "30d" },
];

const BREAKDOWN_TITLES: Record<WebAnalyticsBreakdown, string> = {
  pages: "Top Pages",
  referrers: "Referrers",
  browsers: "Browsers",
  operating_systems: "Operating Systems",
  device_types: "Device Types",
};

export default function Command() {
  const { accounts, accountId, isReady, hasNoAccounts, needsReauthorization, dropdown } = useAccountSelection();
  const sites = usePromise(listWebAnalyticsSites, [accountId], { execute: isReady, ...QUIET });

  const error = accounts.error ?? (isReady ? sites.error : undefined);
  const reload = () => {
    accounts.revalidate();
    if (isReady) sites.revalidate();
  };

  const problem = connectionProblem(error);
  if (problem) return <ConnectionForm problem={problem} onConnected={reload} />;

  const data = sites.data;
  return (
    <List
      isLoading={accounts.isLoading || sites.isLoading}
      searchBarPlaceholder="Search sites…"
      searchBarAccessory={dropdown}
    >
      {error ? (
        <ErrorView error={error} failedTitle="Couldn't load Web Analytics" onRetry={reload} />
      ) : hasNoAccounts ? (
        <NoAccountsView onRetry={reload} />
      ) : data?.sites.length === 0 ? (
        <List.EmptyView
          icon={Icon.BarChart}
          title="No Web Analytics sites"
          description="No site had a page load in the past 7 days."
          actions={
            <ActionPanel>
              <SiteListActions accountId={data.account_id} onRefresh={reload} />
            </ActionPanel>
          }
        />
      ) : (
        data?.sites.map((site, index) => (
          <SiteRows
            key={site.id}
            site={site}
            accountId={data.account_id}
            subtitle={index === 0 ? fetchedSubtitle(data.fetched_at, needsReauthorization) : undefined}
            onRefresh={reload}
          />
        ))
      )}
    </List>
  );
}

function SiteRows({
  site,
  accountId,
  subtitle,
  onRefresh,
}: {
  site: WebAnalyticsSite;
  accountId: string;
  subtitle?: string;
  onRefresh: () => void;
}) {
  if (site.hosts.length <= 1) {
    const row = <SiteRow site={site} accountId={accountId} title={site.name} onRefresh={onRefresh} />;
    return subtitle ? <List.Section subtitle={subtitle}>{row}</List.Section> : row;
  }
  return (
    <List.Section title={site.name} subtitle={subtitle}>
      <SiteRow site={site} accountId={accountId} title="All Hosts" onRefresh={onRefresh} />
      {site.hosts.map((host) => (
        <SiteRow key={host} site={site} accountId={accountId} title={host} host={host} onRefresh={onRefresh} />
      ))}
    </List.Section>
  );
}

function SiteRow({
  site,
  accountId,
  title,
  host,
  onRefresh,
}: {
  site: WebAnalyticsSite;
  accountId: string;
  title: string;
  host?: string;
  onRefresh: () => void;
}) {
  return (
    <List.Item
      icon={{ source: host ? Icon.Link : Icon.Globe, tintColor: Color.SecondaryText }}
      title={title}
      keywords={[site.name, site.id, ...site.hosts]}
      actions={
        <ActionPanel>
          <Action.Push
            title="Show Web Analytics"
            icon={Icon.BarChart}
            target={<SiteAnalytics accountId={accountId} site={site} host={host} />}
          />
          <SiteListActions accountId={accountId} onRefresh={onRefresh} />
        </ActionPanel>
      }
    />
  );
}

function SiteListActions({ accountId, onRefresh }: { accountId?: string; onRefresh: () => void }) {
  return (
    <>
      <Action
        title="Open in MFlare"
        icon={Icon.AppWindow}
        onAction={() => openMFlare(accountId ? { page: "analytics", accountId } : undefined)}
      />
      {accountId && <Action.OpenInBrowser title="Open Cloudflare Dashboard" url={dashboardURL(accountId)} />}
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={onRefresh}
      />
      <ConnectionActions onChange={onRefresh} />
    </>
  );
}

function SiteAnalytics({ accountId, site, host }: { accountId: string; site: WebAnalyticsSite; host?: string }) {
  const [period, setPeriod] = useCachedState<WebAnalyticsPeriod>("webAnalyticsPeriod", "week");
  const { needsReauthorization } = useAccountSelection();
  const report = usePromise(loadReport, [accountId, site.id, host ?? "", period], QUIET);
  const data = report.data;

  return (
    <List
      isLoading={report.isLoading}
      navigationTitle={host ?? site.name}
      searchBarPlaceholder="Search Web Analytics…"
      searchBarAccessory={
        <List.Dropdown tooltip="Period" value={period} onChange={(value) => setPeriod(value as WebAnalyticsPeriod)}>
          {PERIODS.map((item) => (
            <List.Dropdown.Item key={item.value} title={item.title} value={item.value} />
          ))}
        </List.Dropdown>
      }
    >
      {report.error ? (
        <ErrorView error={report.error} failedTitle="Couldn't load Web Analytics" onRetry={report.revalidate} />
      ) : (
        data && (
          <>
            <List.Section title="Overview" subtitle={fetchedSubtitle(data.fetched_at, needsReauthorization)}>
              <MetricRow
                title="Visits"
                value={data.summary.visits}
                change={data.summary.visits_change_percent}
                report={data}
                onRefresh={report.revalidate}
              />
              <MetricRow
                title="Page Views"
                value={data.summary.page_views}
                change={data.summary.page_views_change_percent}
                report={data}
                onRefresh={report.revalidate}
              />
            </List.Section>
            {hasVitals(data.vitals) && (
              <List.Section title="Core Web Vitals">
                <VitalRow
                  kind="lcp"
                  label="LCP"
                  value={data.vitals.lcp_ms}
                  report={data}
                  onRefresh={report.revalidate}
                />
                <VitalRow
                  kind="inp"
                  label="INP"
                  value={data.vitals.inp_ms}
                  report={data}
                  onRefresh={report.revalidate}
                />
                <VitalRow kind="cls" label="CLS" value={data.vitals.cls} report={data} onRefresh={report.revalidate} />
              </List.Section>
            )}
            {data.included_breakdowns.map((breakdown) => (
              <List.Section key={breakdown} title={BREAKDOWN_TITLES[breakdown]}>
                {(data.breakdowns[breakdown] ?? []).map((rank) => (
                  <RankRow
                    key={`${breakdown}:${rank.label}`}
                    breakdown={breakdown}
                    rank={rank}
                    total={data.summary.page_views}
                    report={data}
                    onRefresh={report.revalidate}
                  />
                ))}
              </List.Section>
            ))}
          </>
        )
      )}
    </List>
  );
}

function loadReport(accountId: string, siteId: string, host: string, period: WebAnalyticsPeriod) {
  return getWebAnalytics({ accountId, siteId, host: host || undefined, period });
}

function MetricRow({
  title,
  value,
  change,
  report,
  onRefresh,
}: {
  title: string;
  value: number;
  change: number | null;
  report: WebAnalyticsReport;
  onRefresh: () => void;
}) {
  const accessories: List.Item.Accessory[] = [{ text: formatCount(value) }];
  if (change !== null) {
    accessories.push({ tag: { value: formatChange(change), color: changeColor(change) } });
  }
  return (
    <List.Item
      title={title}
      accessories={accessories}
      actions={<ReportActions title={title} value={formatCount(value)} report={report} onRefresh={onRefresh} />}
    />
  );
}

function VitalRow({
  kind,
  label,
  value,
  report,
  onRefresh,
}: {
  kind: "lcp" | "inp" | "cls";
  label: string;
  value: number | null;
  report: WebAnalyticsReport;
  onRefresh: () => void;
}) {
  if (value === null) return null;
  const text = kind === "cls" ? value.toFixed(3) : formatDuration(value);
  return (
    <List.Item
      title={label}
      accessories={[{ tag: { value: text, color: vitalColor(kind, value) } }]}
      actions={<ReportActions title={label} value={text} report={report} onRefresh={onRefresh} />}
    />
  );
}

function RankRow({
  breakdown,
  rank,
  total,
  report,
  onRefresh,
}: {
  breakdown: WebAnalyticsBreakdown;
  rank: WebAnalyticsRank;
  total: number;
  report: WebAnalyticsReport;
  onRefresh: () => void;
}) {
  const label = rankLabel(breakdown, rank.label);
  return (
    <List.Item
      title={label}
      accessories={[{ text: formatCount(rank.page_views) }, { text: shareText(rank.page_views, total) }]}
      actions={
        <ReportActions title={label} value={formatCount(rank.page_views)} report={report} onRefresh={onRefresh} />
      }
    />
  );
}

function ReportActions({
  title,
  value,
  report,
  onRefresh,
}: {
  title: string;
  value: string;
  report: WebAnalyticsReport;
  onRefresh: () => void;
}) {
  return (
    <ActionPanel>
      <Action.CopyToClipboard title="Copy Value" content={`${title}: ${value}`} />
      <Action
        title="Open in MFlare"
        icon={Icon.AppWindow}
        onAction={() => openMFlare({ page: "analytics", accountId: report.account_id })}
      />
      <Action.OpenInBrowser title="Open Cloudflare Dashboard" url={dashboardURL(report.account_id)} />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={onRefresh}
      />
      <ConnectionActions onChange={onRefresh} />
    </ActionPanel>
  );
}

function hasVitals(vitals: WebVitals): boolean {
  return vitals.lcp_ms !== null || vitals.inp_ms !== null || vitals.cls !== null;
}

function rankLabel(breakdown: WebAnalyticsBreakdown, label: string): string {
  if (breakdown === "referrers" && label === "") return "Direct";
  if (breakdown === "device_types") {
    if (label === "desktop") return "Desktop";
    if (label === "mobile") return "Mobile";
    if (label === "tablet") return "Tablet";
  }
  return label || "Unknown";
}

function vitalColor(kind: "lcp" | "inp" | "cls", value: number): Color {
  let good = 0.1;
  let fair = 0.25;
  if (kind === "lcp") {
    good = 2500;
    fair = 4000;
  } else if (kind === "inp") {
    good = 200;
    fair = 500;
  }
  if (value <= good) return Color.Green;
  if (value <= fair) return Color.Yellow;
  return Color.Red;
}

function changeColor(percent: number): Color {
  if (percent > 0) return Color.Green;
  if (percent < 0) return Color.Red;
  return Color.SecondaryText;
}

function formatChange(percent: number): string {
  const rounded = Math.round(percent * 100) / 100;
  const text = Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(2);
  return `${percent > 0 ? "+" : ""}${text}%`;
}

function formatCount(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function formatDuration(milliseconds: number): string {
  if (milliseconds >= 1000) return `${(milliseconds / 1000).toFixed(2)} s`;
  return `${Math.round(milliseconds)} ms`;
}

function shareText(part: number, total: number): string {
  if (total <= 0) return "0%";
  return `${Math.round((part / total) * 100)}%`;
}

function fetchedSubtitle(fetchedAt: string, needsReauthorization: boolean): string {
  const minutes = Math.round((Date.now() - new Date(fetchedAt).getTime()) / 60_000);
  const fetched =
    minutes < 1
      ? "Fetched just now"
      : minutes < 60
        ? `Fetched ${minutes} min ago`
        : `Fetched ${Math.round(minutes / 60)} h ago`;
  return needsReauthorization ? `${fetched} · ${REAUTHORIZE_NOTE}` : fetched;
}

function dashboardURL(accountId: string): string {
  return `https://dash.cloudflare.com/${accountId}/web-analytics`;
}
