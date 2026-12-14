import { Action, ActionPanel, Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { Fragment, ReactElement } from "react";
import {
  ApexJobsAccessError,
  FailedApexJob,
  getOrgHealth,
  LimitReading,
  OrgHealthUnavailableError,
} from "../lib/org-health";
import { openOrg, openOrgToPage } from "../lib/sfdx";
import { TrustAlert, trustInstanceUrl } from "../lib/trust";
import {
  classifyWidgetError,
  describeWidgetError,
  openManageOrgs,
  resolveWidgetOrg,
  runWidgetAction,
} from "../lib/widget-org";
import { formatRelativeTime } from "../lib/utils";

const APEX_JOBS_PATH = "/lightning/setup/AsyncApexJobs/home";
const SYSTEM_OVERVIEW_PATH = "/lightning/setup/SystemOverview/home";
const STORAGE_PATH = "/lightning/setup/CompanyResourceDisk/home";
const AUDIT_TRAIL_PATH = "/lightning/setup/SecurityEvents/home";
const JOBS_LIMIT = 20;

async function loadOrgHealth(preferredOrg?: string) {
  const { org, target, label } = await resolveWidgetOrg(preferredOrg);
  const health = await getOrgHealth(target, org.username, { hours: 24, limit: JOBS_LIMIT });
  return { target, label, fetchedAt: new Date().toISOString(), ...health };
}

function shortDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function jobErrorText(job: FailedApexJob): string {
  if (job.extendedStatus) return job.extendedStatus.replace(/\s+/g, " ").trim();
  if (job.numberOfErrors > 0) {
    return job.totalJobItems > 0
      ? `${job.numberOfErrors} of ${job.totalJobItems} batches failed`
      : `${job.numberOfErrors} error${job.numberOfErrors === 1 ? "" : "s"}`;
  }
  return job.status;
}

/** Same thresholds as Org Details: orange from 70%, red from 90%. Blue below, as the ring's normal colour. */
export function usageColor(fraction: number): Color {
  if (fraction >= 0.9) return Color.Red;
  if (fraction >= 0.7) return Color.Orange;
  return Color.Blue;
}

/** "12%", or "<1%" for a little use, so a nearly empty ring doesn't read as zero. */
export function percentText(reading: LimitReading): string {
  const percent = (reading.used / reading.max) * 100;
  if (reading.used > 0 && percent < 1) return "<1%";
  return `${Math.round(percent)}%`;
}

function formatMb(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb.toLocaleString()} MB`;
}

function trustGauge(alert: TrustAlert) {
  if (alert.kind === "incident") {
    const color = alert.severity === "major" ? Color.Red : Color.Orange;
    return {
      id: `trust-incident-${alert.id}`,
      title: `Incident on ${alert.instanceKey}`,
      value: "Incident",
      subtitle: alert.instanceKey,
      icon: { source: Icon.Warning, tintColor: color },
      color,
      tooltip: [
        alert.type,
        alert.serviceKeys.slice(0, 3).join(", "),
        alert.startTime && formatRelativeTime(alert.startTime),
      ]
        .filter(Boolean)
        .join(" · "),
    };
  }
  const when = alert.inProgress
    ? `until ${shortDateTime(alert.plannedEndTime)}`
    : shortDateTime(alert.plannedStartTime);
  return {
    id: `trust-maintenance-${alert.id}`,
    title: `Maintenance on ${alert.instanceKey}`,
    value: alert.inProgress ? "Now" : "Soon",
    subtitle: "Maintenance",
    icon: { source: Icon.Hammer, tintColor: Color.Orange },
    color: Color.Orange,
    tooltip: `${alert.name} · ${when}`,
  };
}

function TrustGauge({ alert, isStale, note }: { alert: TrustAlert; isStale: boolean; note: string }) {
  const gauge = trustGauge(alert);
  return (
    <Widget.Gauges.Item
      id={gauge.id}
      title={gauge.title}
      subtitle={gauge.subtitle}
      value={gauge.value}
      fraction={1}
      color={gauge.color}
      icon={gauge.icon}
      isStale={isStale}
      tooltip={`${gauge.tooltip}${note}`}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Trust Status" url={trustInstanceUrl(alert.instanceKey)} />
        </ActionPanel>
      }
    />
  );
}

/** How urgent a ring is. Rings are shown most urgent first; a small card pages through at most four. */
export enum Severity {
  /** Act now: a major incident, failed Apex jobs, a limit at 90% or more. */
  Critical = 0,
  /** Watch: a minor incident, maintenance under way, a limit at 70% or more, jobs that couldn't be checked. */
  Warning = 1,
  /** Worth a look: maintenance coming up, Setup changes made today. */
  Info = 2,
  /** All fine. */
  Normal = 3,
}

export function limitSeverity(fraction: number): Severity {
  if (fraction >= 0.9) return Severity.Critical;
  if (fraction >= 0.7) return Severity.Warning;
  return Severity.Normal;
}

export function trustSeverity(alert: TrustAlert): Severity {
  if (alert.kind === "incident") return alert.severity === "major" ? Severity.Critical : Severity.Warning;
  return alert.inProgress ? Severity.Warning : Severity.Info;
}

/**
 * Most urgent first. Rings of the same severity keep the order they were given in, so a quiet org still
 * starts with API calls.
 */
export function bySeverity<T extends { severity: Severity }>(entries: T[]): T[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => a.entry.severity - b.entry.severity || a.index - b.index)
    .map(({ entry }) => entry);
}

export default function OrgHealthWidget() {
  const { org: preferredOrg } = getPreferenceValues<Preferences.Widgets.OrgHealth>();
  const { data, error, isLoading } = useCachedPromise(loadOrgHealth, [preferredOrg], {
    // Widgets render failures as an EmptyState, not a toast.
    onError: () => undefined,
  });

  // When the org can't be read, the error still carries Salesforce Trust's answer for the instance: during an
  // outage the org is down but Trust isn't, and the incident is the one thing worth showing.
  const orgError = error instanceof OrgHealthUnavailableError ? error.orgError : error;
  const freshTrustAlerts = error instanceof OrgHealthUnavailableError ? error.trustAlerts : undefined;

  // A failed refresh while offline keeps the last readings on screen, faded, instead of an error.
  const isStale = Boolean(error && data && classifyWidgetError(orgError) === "offline");

  if (error && !isStale) {
    const { title, subtitle } =
      orgError instanceof ApexJobsAccessError
        ? { title: "No access to Apex jobs", subtitle: "Needs View Setup" }
        : describeWidgetError(orgError, preferredOrg);
    const alert = freshTrustAlerts?.[0];
    if (alert) {
      // The Trust alert first, then a ring saying the org didn't answer (likely the same outage).
      return (
        <Widget.Gauges
          isLoading={isLoading}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Trust Status" url={trustInstanceUrl(alert.instanceKey)} />
              <Action title="Manage Salesforce Orgs" icon={Icon.List} onAction={openManageOrgs} />
            </ActionPanel>
          }
        >
          <TrustGauge alert={alert} isStale={false} note="" />
          <Widget.Gauges.Item
            id="org-unreachable"
            title="Org didn't answer"
            subtitle="Org unreachable"
            value="?"
            color={Color.SecondaryText}
            icon={{ source: Icon.WifiDisabled, tintColor: Color.SecondaryText }}
            tooltip={`${title}: ${subtitle}`}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Trust Status" url={trustInstanceUrl(alert.instanceKey)} />
                <Action title="Manage Salesforce Orgs" icon={Icon.List} onAction={openManageOrgs} />
              </ActionPanel>
            }
          />
          <Widget.EmptyState title="Org unreachable" subtitle={subtitle} />
        </Widget.Gauges>
      );
    }
    return (
      <Widget.Gauges
        isLoading={isLoading}
        actions={
          <ActionPanel>
            <Action title="Manage Salesforce Orgs" icon={Icon.List} onAction={openManageOrgs} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title={title} subtitle={subtitle} />
      </Widget.Gauges>
    );
  }

  if (!data) {
    return (
      <Widget.Gauges isLoading={isLoading}>
        <Widget.EmptyState title="Org Health" subtitle="Loading…" />
      </Widget.Gauges>
    );
  }

  const { target, label, limits } = data;
  const openPage = (failure: string, path: string) => () =>
    runWidgetAction(failure, () => openOrgToPage(target, "custom", path));
  const openApexJobs = openPage("Couldn't open Apex Jobs", APEX_JOBS_PATH);
  const openWholeOrg = () => runWidgetAction("Couldn't open org", () => openOrg(target));
  const staleNote = isStale ? ` · Couldn't refresh; from ${formatRelativeTime(data.fetchedAt)}` : "";

  // Most urgent first: a small card shows one gauge per page and pages through at most four.
  // While stale, Trust's fresh answer (from the failed refresh) beats the one saved with the old readings.
  const trustAlert = freshTrustAlerts ? freshTrustAlerts[0] : data.trustAlerts[0];
  const trustIsStale = isStale && !freshTrustAlerts;
  const jobs = data.failedJobs;
  const jobsCount = jobs.length >= JOBS_LIMIT ? `${JOBS_LIMIT}+` : String(jobs.length);
  const jobsTooltip = data.jobsError
    ? data.jobsError.kind === "access"
      ? "No access to Apex jobs: needs View Setup and Configuration"
      : "Couldn't load Apex jobs"
    : jobs.length === 0
      ? `No failed Apex jobs in the last 24 hours in ${label}`
      : jobs
          .slice(0, 3)
          .map((job) => `${job.className || job.jobType}: ${formatRelativeTime(job.completedDate)}`)
          .join(" · ");

  const limitGauge = (
    id: string,
    reading: LimitReading | undefined,
    subtitle: string,
    icon: Icon,
    detail: (r: LimitReading) => string,
    path: string,
  ) => {
    if (!reading) return undefined;
    const fraction = Math.min(1, reading.used / reading.max);
    const color = usageColor(fraction);
    return {
      key: id,
      severity: limitSeverity(fraction),
      node: (
        <Widget.Gauges.Item
          key={id}
          id={id}
          title={subtitle}
          subtitle={subtitle}
          value={percentText(reading)}
          fraction={fraction}
          color={color}
          icon={{ source: icon, tintColor: color }}
          isStale={isStale}
          tooltip={`${detail(reading)}${staleNote}`}
          actions={
            <ActionPanel>
              <Action title="Open in Setup" icon={Icon.Globe} onAction={openPage("Couldn't open Setup", path)} />
              <Action.CopyToClipboard title="Copy Usage" content={`${subtitle}: ${detail(reading)}`} />
            </ActionPanel>
          }
        />
      ),
    };
  };

  const jobsGauge = data.jobsError ? (
    <Widget.Gauges.Item
      id="failed-jobs"
      title="Failed jobs"
      subtitle="Apex jobs"
      value="?"
      color={Color.SecondaryText}
      icon={{ source: Icon.Bolt, tintColor: Color.SecondaryText }}
      tooltip={`${jobsTooltip}${staleNote}`}
      actions={
        <ActionPanel>
          <Action title="Open Apex Jobs" icon={Icon.List} onAction={openApexJobs} />
        </ActionPanel>
      }
    />
  ) : (
    <Widget.Gauges.Item
      id="failed-jobs"
      title="Failed jobs in 24h"
      subtitle={jobs.length === 1 ? "failed job" : "failed jobs"}
      value={jobsCount}
      fraction={1}
      color={jobs.length > 0 ? Color.Red : Color.Green}
      icon={
        jobs.length > 0
          ? { source: Icon.XMarkCircle, tintColor: Color.Red }
          : { source: Icon.CheckCircle, tintColor: Color.Green }
      }
      isStale={isStale}
      tooltip={`${jobsTooltip}${staleNote}`}
      actions={
        <ActionPanel>
          <Action title="Open Apex Jobs" icon={Icon.List} onAction={openApexJobs} />
          {jobs[0] ? (
            <Action.CopyToClipboard
              title="Copy Latest Error"
              content={`${jobs[0].className || jobs[0].jobType}: ${jobErrorText(jobs[0])}`}
            />
          ) : null}
        </ActionPanel>
      }
    />
  );
  const changes = data.setupChanges;
  const changesGauge = changes ? (
    <Widget.Gauges.Item
      id="setup-changes"
      title="Setup changes today"
      subtitle={changes.count === 1 ? "Setup change" : "Setup changes"}
      value={String(changes.count)}
      fraction={1}
      color={changes.count > 0 ? Color.Purple : Color.SecondaryText}
      icon={{ source: Icon.Gear, tintColor: changes.count > 0 ? Color.Purple : Color.SecondaryText }}
      isStale={isStale}
      tooltip={`${
        changes.latest.length > 0
          ? changes.latest
              .map(
                (c) => `${[c.createdBy, c.display].filter(Boolean).join(": ")} (${formatRelativeTime(c.createdDate)})`,
              )
              .join(" · ")
          : `No Setup changes today in ${label}`
      }${staleNote}`}
      actions={
        <ActionPanel>
          <Action
            title="Open Setup Audit Trail"
            icon={Icon.List}
            onAction={openPage("Couldn't open Setup Audit Trail", AUDIT_TRAIL_PATH)}
          />
        </ActionPanel>
      }
    />
  ) : null;
  const jobsSeverity = data.jobsError ? Severity.Warning : jobs.length > 0 ? Severity.Critical : Severity.Normal;
  const changesSeverity = changes && changes.count > 0 ? Severity.Info : Severity.Normal;

  // Listed in their order for a quiet org, then ranked: the most urgent rings make the first pages.
  const rings = bySeverity(
    [
      trustAlert && {
        key: "trust",
        severity: trustSeverity(trustAlert),
        node: <TrustGauge alert={trustAlert} isStale={trustIsStale} note={trustIsStale ? staleNote : ""} />,
      },
      limitGauge(
        "api-requests",
        limits?.api,
        "API calls",
        Icon.Network,
        (r) => `${r.used.toLocaleString()} of ${r.max.toLocaleString()} daily API requests used`,
        SYSTEM_OVERVIEW_PATH,
      ),
      { key: "failed-jobs", severity: jobsSeverity, node: jobsGauge },
      changesGauge && { key: "setup-changes", severity: changesSeverity, node: changesGauge },
      limitGauge(
        "data-storage",
        limits?.dataStorage,
        "Data storage",
        Icon.HardDrive,
        (r) => `${formatMb(r.used)} of ${formatMb(r.max)} data storage used`,
        STORAGE_PATH,
      ),
      limitGauge(
        "file-storage",
        limits?.fileStorage,
        "File storage",
        Icon.Document,
        (r) => `${formatMb(r.used)} of ${formatMb(r.max)} file storage used`,
        STORAGE_PATH,
      ),
    ].filter((ring): ring is { severity: Severity; node: ReactElement; key: string } => Boolean(ring)),
  );

  return (
    <Widget.Gauges
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action title="Open Apex Jobs" icon={Icon.List} onAction={openApexJobs} />
          <Action title="Open Org" icon={Icon.Globe} onAction={openWholeOrg} />
        </ActionPanel>
      }
    >
      {rings.map((ring) => (
        <Fragment key={ring.key}>{ring.node}</Fragment>
      ))}
      <Widget.EmptyState title="No readings" subtitle={label} />
    </Widget.Gauges>
  );
}
