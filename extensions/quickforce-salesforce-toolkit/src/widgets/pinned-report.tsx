import { Action, ActionPanel, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import {
  parseReportRef,
  REPORTS_HOME_PATH,
  ReportError,
  reportLightningPath,
  reportTotalsText,
  runReportSummary,
} from "../lib/reports";
import { openOrgToPage } from "../lib/sfdx";
import { formatRelativeTime } from "../lib/utils";
import {
  classifyWidgetError,
  describeWidgetError,
  openManageOrgs,
  resolveWidgetOrg,
  runWidgetAction,
} from "../lib/widget-org";

async function loadPinnedReport(preferredOrg: string | undefined, reportId: string) {
  const { target } = await resolveWidgetOrg(preferredOrg);
  try {
    const summary = await runReportSummary(target, reportId);
    return { target, summary, fetchedAt: new Date().toISOString() };
  } catch (error) {
    if (error instanceof ReportError) error.target = target;
    throw error;
  }
}

function openReport(target: string, reportId: string) {
  return runWidgetAction("Couldn't open report", () => openOrgToPage(target, "custom", reportLightningPath(reportId)));
}

function reportErrorText(error: ReportError): { title: string; subtitle: string } {
  switch (error.kind) {
    case "forbidden":
      return { title: "No access to report", subtitle: "Ask an admin to share it" };
    case "not-found":
      return { title: "Report not found", subtitle: "Check widget settings" };
    case "timeout":
      return { title: "Report too slow", subtitle: "Try a filtered summary" };
  }
}

/** Errors worth keeping the last values on screen for, marked stale, rather than replacing them. */
function isTransient(error: Error): boolean {
  if (error instanceof ReportError) return error.kind === "timeout";
  return classifyWidgetError(error) === "offline";
}

export default function PinnedReportWidget() {
  const { org: preferredOrg, report, label } = getPreferenceValues<Preferences.Widgets.PinnedReport>();
  const ref = parseReportRef(report);
  const reportId = ref.kind === "ok" ? ref.id : "";

  const { data, error, isLoading } = useCachedPromise(loadPinnedReport, [preferredOrg, reportId], {
    execute: ref.kind === "ok",
    // Widgets render failures as an EmptyState, not a toast.
    onError: () => undefined,
  });

  if (ref.kind !== "ok") {
    return (
      <Widget.Stats isLoading={false}>
        {ref.kind === "blank" ? (
          <Widget.EmptyState title="No report chosen" subtitle="Add one in widget settings" />
        ) : (
          <Widget.EmptyState title="Not a report ID" subtitle="Use 00O… or a report link" />
        )}
      </Widget.Stats>
    );
  }

  const showStale = error && data && isTransient(error);

  if (error && !showStale) {
    if (error instanceof ReportError) {
      const { title, subtitle } = reportErrorText(error);
      const target = error.target ?? data?.target;
      return (
        <Widget.Stats
          isLoading={isLoading}
          actions={
            target ? (
              <ActionPanel>
                {error.kind === "not-found" ? (
                  <Action
                    title="Open Reports"
                    icon={Icon.List}
                    onAction={() =>
                      runWidgetAction("Couldn't open Reports", () => openOrgToPage(target, "custom", REPORTS_HOME_PATH))
                    }
                  />
                ) : (
                  <Action title="Open Report" icon={Icon.Globe} onAction={() => openReport(target, reportId)} />
                )}
              </ActionPanel>
            ) : undefined
          }
        >
          <Widget.EmptyState title={title} subtitle={subtitle} />
        </Widget.Stats>
      );
    }
    const { title, subtitle } = describeWidgetError(error, preferredOrg);
    return (
      <Widget.Stats
        isLoading={isLoading}
        actions={
          <ActionPanel>
            <Action title="Manage Salesforce Orgs" icon={Icon.List} onAction={openManageOrgs} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title={title} subtitle={subtitle} />
      </Widget.Stats>
    );
  }

  if (!data) {
    return (
      <Widget.Stats isLoading={isLoading}>
        <Widget.EmptyState title={label?.trim() || "Pinned Report"} subtitle="Loading…" />
      </Widget.Stats>
    );
  }

  const { target, summary } = data;
  const cardTitle = label?.trim() || summary.name;
  const open = () => openReport(target, summary.id);
  const totalsText = reportTotalsText(summary, cardTitle);
  const staleNote = showStale ? `Couldn't refresh · last updated ${formatRelativeTime(data.fetchedAt)}` : undefined;

  const actions = (
    <ActionPanel>
      <Action title="Open Report" icon={Icon.Globe} onAction={open} />
      <Action.CopyToClipboard title="Copy Totals" content={totalsText} />
    </ActionPanel>
  );

  if (summary.stats.length === 0) {
    return (
      <Widget.Stats isLoading={isLoading} actions={actions}>
        <Widget.EmptyState title="No totals to show" subtitle="Add a summary field" />
      </Widget.Stats>
    );
  }

  return (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      {summary.stats.map((stat, index) => (
        <Widget.Stats.Item
          key={stat.id}
          id={stat.id}
          // The Stats template has no card title, so a custom title names the first (most important) stat.
          title={index === 0 && label?.trim() ? label.trim() : stat.title}
          value={stat.value}
          fraction={stat.fraction}
          isStale={showStale ? true : undefined}
          tooltip={
            [index === 0 && label?.trim() ? stat.title : undefined, stat.tooltip, staleNote]
              .filter(Boolean)
              .join(" · ") || undefined
          }
          actions={actions}
        />
      ))}
      <Widget.EmptyState title="No totals to show" subtitle="Add a summary field" />
    </Widget.Stats>
  );
}
