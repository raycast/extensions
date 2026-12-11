import { Action, ActionPanel, Color, Detail, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, type ReactNode } from "react";
import { canRetry, retryFailedJob } from "../actions";
import type { Account } from "../accounts";
import type { Job, Site } from "../api/types";
import { fetchJob, fetchJobsPage } from "../data";
import { describeError, showErrorToast } from "../errors";
import { isRunning, jobIcon } from "../jobs";
import { Shortcuts } from "../shortcuts";
import { formatDateTime } from "../site-status";

/** Jobs read at once: running ones first, then the 30 most recent that ended. */
const JOBS_READ = 50;
const RECENT_SHOWN = 30;
/** While a job runs, the view reloads at the API's pace, never faster than this. */
const MIN_RELOAD_SECONDS = 5;

/**
 * Reload while a job runs and the view is open, at the pace the API asks for.
 * The next reload is planned each time a request settles, a failed one
 * included, so one failure never stops the view from following the job.
 */
function useReloadWhileRunning(running: Job[], isLoading: boolean, revalidate: () => void) {
  const seconds =
    running.length === 0
      ? 0
      : Math.max(MIN_RELOAD_SECONDS, Math.min(...running.map((job) => job.poll_after_seconds ?? MIN_RELOAD_SECONDS)));

  useEffect(() => {
    if (seconds === 0 || isLoading) return;
    const timer = setTimeout(revalidate, seconds * 1000);
    return () => clearTimeout(timer);
  }, [seconds, isLoading, revalidate]);
}

const STATUS_LABELS: Record<string, { value: string; color: Color }> = {
  queued: { value: "Queued", color: Color.SecondaryText },
  running: { value: "Running", color: Color.Blue },
  success: { value: "Success", color: Color.Green },
  warning: { value: "Warning", color: Color.Orange },
  failed: { value: "Failed", color: Color.Red },
};

const ORIGINS: Record<string, string> = {
  dashboard: "Started from the dashboard",
  api: "Started through the API",
  mcp: "Started by an AI agent (MCP)",
  schedule: "Started by a schedule",
  system: "Started by ConstellaWP",
};

function originText(job: Job): string | undefined {
  if (!job.origin) return undefined;
  const base = ORIGINS[job.origin.via] ?? job.origin.via;
  const by = job.origin.client ?? job.origin.token_name;
  return by ? `${base} (${by})` : base;
}

function accessories(job: Job): List.Item.Accessory[] {
  const items: List.Item.Accessory[] = [];
  if (job.status === "running") {
    if (job.current_item) items.push({ text: job.current_item.name, tooltip: "Working on" });
    if (job.progress !== null) items.push({ text: `${job.progress}%` });
  } else if (job.status === "queued") {
    items.push({ text: job.waiting_for_backup ? "Waiting for the backup" : "Queued" });
  } else if (job.duration) {
    items.push({ text: job.duration, tooltip: "Duration" });
  }
  const when = job.finished_at ?? job.started_at ?? job.created_at;
  items.push({ date: new Date(when), tooltip: `${job.finished_at ? "Ended" : "Started"} ${formatDateTime(when)}` });
  return items;
}

function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*_{}[\]()#+\-.!|>])/g, "\\$1");
}

function jobMarkdown(job: Job): string {
  const lines = [`# ${escapeMarkdown(job.type_label)}`, "", escapeMarkdown(job.site_name ?? ""), ""];
  if (job.error) lines.push("## Error", "", "```", job.error, "```", "");
  const reasons = Object.entries(job.reasons ?? {});
  if (reasons.length > 0) {
    lines.push("## Items Not Updated", "", "| Item | Reason |", "|---|---|");
    for (const [item, reason] of reasons) {
      lines.push(`| ${escapeMarkdown(item)} | ${escapeMarkdown(reason).replace(/\n/g, " ")} |`);
    }
    lines.push("");
  }
  if (job.progress_message && isRunning(job)) lines.push(escapeMarkdown(job.progress_message));
  return lines.join("\n");
}

function JobActions({ account, job, onReload }: { account: Account; job: Job; onReload: () => void }) {
  return (
    <>
      <Action.OpenInBrowser title="Open in ConstellaWP" icon={Icon.AppWindow} url={job.dashboard_url} />
      {canRetry(account, job) && (
        <Action
          title="Retry Job"
          icon={Icon.RotateClockwise}
          shortcut={Shortcuts.Retry}
          // Retrying an update changes the site's files again.
          style={job.type.startsWith("update") ? Action.Style.Destructive : Action.Style.Regular}
          onAction={() => retryFailedJob(account, job, { onDone: onReload })}
        />
      )}
      {job.error && <Action.CopyToClipboard title="Copy Error" content={job.error} shortcut={Shortcuts.CopyError} />}
      <Action.CopyToClipboard title="Copy Job ID" content={job.id} />
    </>
  );
}

/** One job, read again by its ID and followed while it runs. */
function JobDetail({ account, job: opened, onReload }: { account: Account; job: Job; onReload: () => void }) {
  const { data, isLoading, revalidate } = useCachedPromise(
    (accountId: string, jobId: string) => fetchJob(account, jobId),
    [account.id, opened.id],
    { initialData: opened, onError: (failure) => showErrorToast(failure, account, "Couldn't Load Job") },
  );
  const job = data ?? opened;
  useReloadWhileRunning(isRunning(job) ? [job] : [], isLoading, revalidate);

  const reload = () => {
    revalidate();
    onReload();
  };
  const status = STATUS_LABELS[job.status] ?? { value: job.status, color: Color.SecondaryText };
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`${job.type_label} · ${job.site_name ?? ""}`}
      markdown={jobMarkdown(job)}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item text={status.value} color={status.color} />
          </Detail.Metadata.TagList>
          {job.site_name && <Detail.Metadata.Label title="Site" text={job.site_name} />}
          {job.progress !== null && isRunning(job) && (
            <Detail.Metadata.Label title="Progress" text={`${job.progress}%`} />
          )}
          {job.updated_count !== null && <Detail.Metadata.Label title="Updated" text={String(job.updated_count)} />}
          {!!job.failed_count && <Detail.Metadata.Label title="Failed" text={String(job.failed_count)} />}
          {!!job.blocked_count && <Detail.Metadata.Label title="Blocked" text={String(job.blocked_count)} />}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Queued" text={formatDateTime(job.created_at)} />
          {job.started_at && <Detail.Metadata.Label title="Started" text={formatDateTime(job.started_at)} />}
          {job.finished_at && <Detail.Metadata.Label title="Ended" text={formatDateTime(job.finished_at)} />}
          {job.duration && <Detail.Metadata.Label title="Duration" text={job.duration} />}
          {originText(job) && <Detail.Metadata.Label title="Origin" text={originText(job)} />}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Job ID" text={job.id} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <JobActions account={account} job={job} onReload={reload} />
          <ActionPanel.Section>
            <Action title="Reload Job" icon={Icon.ArrowClockwise} shortcut={Shortcuts.Reload} onAction={reload} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

interface Props {
  account: Account;
  /** Only this site's jobs. */
  site?: Pick<Site, "id" | "name">;
  searchBarAccessory?: List.Props["searchBarAccessory"];
  /** Shown above the jobs, for an account with a problem. */
  children?: ReactNode;
}

/** Running and recent jobs, reloaded while one runs (raycast.md § 5.3). */
export default function ActivityList({ account, site, searchBarAccessory, children }: Props) {
  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (accountId: string, siteId: string) =>
      (await fetchJobsPage(account, { site: siteId || undefined, per_page: JOBS_READ })).data,
    [account.id, site?.id ?? ""],
    { onError: (failure) => showErrorToast(failure, account, "Couldn't Load Activity") },
  );

  const jobs = data ?? [];
  const running = jobs.filter(isRunning);
  const recent = jobs.filter((job) => !isRunning(job)).slice(0, RECENT_SHOWN);

  useReloadWhileRunning(running, isLoading, revalidate);

  const failure = error ? describeError(error) : undefined;

  const item = (job: Job) => (
    <List.Item
      key={job.id}
      icon={{ value: jobIcon(job), tooltip: STATUS_LABELS[job.status]?.value ?? job.status }}
      title={job.type_label}
      subtitle={site ? undefined : (job.site_name ?? undefined)}
      keywords={[job.site_name ?? "", job.status, job.type]}
      accessories={accessories(job)}
      actions={
        <ActionPanel title={`${job.type_label} · ${job.site_name ?? ""}`}>
          <Action.Push
            title="Show Details"
            icon={Icon.Sidebar}
            target={<JobDetail account={account} job={job} onReload={revalidate} />}
          />
          <JobActions account={account} job={job} onReload={revalidate} />
          <ActionPanel.Section>
            <Action
              title="Reload Activity"
              icon={Icon.ArrowClockwise}
              shortcut={Shortcuts.Reload}
              onAction={revalidate}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );

  return (
    <List
      isLoading={isLoading}
      navigationTitle={site ? `Activity of ${site.name}` : undefined}
      searchBarPlaceholder={site ? "Filter jobs…" : `Filter ${account.name} jobs…`}
      searchBarAccessory={searchBarAccessory}
    >
      {children}
      {!children && (
        <List.EmptyView
          icon={failure ? Icon.Warning : Icon.BulletPoints}
          title={failure ? failure.title : "No Activity"}
          description={failure ? failure.message : "No backup, update or sync has run yet."}
          actions={
            <ActionPanel>
              <Action title="Reload Activity" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}
      <List.Section title="Running" subtitle={running.length > 0 ? String(running.length) : undefined}>
        {running.map(item)}
      </List.Section>
      <List.Section title="Recent">{recent.map(item)}</List.Section>
    </List>
  );
}
