import { Action, ActionPanel, Icon, Keyboard, launchCommand, LaunchType, List } from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import type { Cli } from "./cli/client";
import type { ReportSummary } from "./cli/documents";
import { describeErrorForView } from "./components/error-view";
import { ReportDetail } from "./components/report-detail";
import { ReportFiles } from "./components/report-files";
import { WithCli } from "./components/with-cli";
import { reportUrl, useAppInstalled } from "./lib/app";
import { showError } from "./lib/feedback";
import { formatCount, formatDateTime, oneLine, placeName } from "./lib/format";
import { groupByDay } from "./lib/history";
import { reportOutcome, summaryText } from "./lib/outcomes";
import { useVerify } from "./lib/use-verify";
import { openFolder } from "./lib/volumes";

export default function Command() {
  return <WithCli>{(cli) => <HistoryList cli={cli} />}</WithCli>;
}

function HistoryList({ cli }: { cli: Cli }) {
  const {
    data: reports = [],
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(() => cli.history(), [], {
    onError: (cause) => {
      void showError(cause);
    },
  });
  const { data: presets = [] } = usePromise(cli.layouts, [], { onError: () => undefined });
  const isAppInstalled = useAppInstalled();
  const verify = useVerify(cli);

  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  const renderReport = (report: ReportSummary) => {
    const { label, icon, color } = reportOutcome(report);
    return (
      <List.Item
        key={report.job_id}
        id={report.job_id}
        icon={{ source: icon, tintColor: color }}
        title={oneLine(report.name ?? report.source.name)}
        keywords={[label, report.outcome, report.source.name, ...(report.source.camera?.split(" ") ?? [])]}
        accessories={[{ date: report.finished_at, tooltip: `${label}, ${formatDateTime(report.finished_at)}` }]}
        detail={<ReportDetail report={report} presets={presets} />}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              {report.destinations.map(({ path }) => (
                <Action
                  key={path}
                  title={report.destinations.length > 1 ? `Open Destination on ${placeName(path)}` : "Open Destination"}
                  icon={Icon.Folder}
                  onAction={() => openFolder(path)}
                />
              ))}
              <Action.Push
                title="Show Files"
                icon={Icon.List}
                shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                target={<ReportFiles cli={cli} jobId={report.job_id} />}
              />
              <Action
                title="Verify Again"
                icon={Icon.CheckRosette}
                shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
                onAction={() => verify(report)}
              />
            </ActionPanel.Section>
            <ActionPanel.Section>
              {isAppInstalled && (
                <Action.Open
                  title="Open in FrameHarbor"
                  icon={Icon.AppWindow}
                  target={reportUrl(report.job_id)}
                  shortcut={Keyboard.Shortcut.Common.Open}
                />
              )}
              <Action.CopyToClipboard
                title="Copy Summary"
                content={summaryText(report)}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
              {refresh}
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  };

  const emptyText = error
    ? describeErrorForView(error)
    : { title: "No ingests yet", description: "Every ingest leaves a report here." };

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={reports.length > 0}
      searchBarPlaceholder="Search by card, camera or outcome"
    >
      {!isLoading && (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.Clock}
          {...emptyText}
          actions={
            <ActionPanel>
              <Action title="Ingest Card" icon={Icon.Download} onAction={openIngest} />
              {refresh}
            </ActionPanel>
          }
        />
      )}
      {groupByDay(reports, new Date()).map(({ heading, reports: ofDay }) => (
        <List.Section key={heading} title={heading} subtitle={formatCount(ofDay.length, "ingest")}>
          {ofDay.map(renderReport)}
        </List.Section>
      ))}
    </List>
  );
}

async function openIngest() {
  try {
    await launchCommand({ name: "ingest", type: LaunchType.UserInitiated });
  } catch (error) {
    await showError(error);
  }
}
