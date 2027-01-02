import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, Keyboard, List } from "@raycast/api";
import { launchCommand, LaunchType, showToast, Toast, useNavigation } from "@raycast/api";
import type { LaunchProps } from "@raycast/api";
import { getProgressIcon, usePromise } from "@raycast/utils";
import { useState } from "react";
import type { IngestOptions } from "./cli/arguments";
import type { Cli } from "./cli/client";
import type { Job, ReportSummary, Source } from "./cli/documents";
import { describeErrorForView } from "./components/error-view";
import { IngestForm } from "./components/ingest-form";
import { PlanPreview } from "./components/plan-preview";
import { ReportFiles } from "./components/report-files";
import { JobDetail, SourceDetail } from "./components/source-detail";
import { WithCli } from "./components/with-cli";
import { sourceUrl, useAppInstalled } from "./lib/app";
import { showError, showIngestStarted, withToast } from "./lib/feedback";
import { formatBytes, formatDateTime, oneLine } from "./lib/format";
import { OUTCOMES, outcomeSentence } from "./lib/outcomes";
import { buildSections, progressParts } from "./lib/rows";
import type { SourceRow, TrackedJob } from "./lib/rows";
import { useLiveSources } from "./lib/use-live-sources";
import { useSourceDetails } from "./lib/use-source-details";
import { ejectVolume } from "./lib/volumes";

// A finished job is among the newest reports, even when several end together.
const RECENT_REPORTS = 20;

// Finder ejects with the same keys. Raycast reserves them for "Edit", which this list does not have.
const EJECT_SHORTCUT: Keyboard.Shortcut = { modifiers: ["cmd"], key: "e" };

type Props = LaunchProps<{ launchContext?: { sourcePath?: string } }>;

export default function Command({ launchContext }: Props) {
  return <WithCli>{(cli) => <IngestList cli={cli} initialPath={launchContext?.sourcePath} />}</WithCli>;
}

function IngestList({ cli, initialPath }: { cli: Cli; initialPath?: string }) {
  const { push } = useNavigation();
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const { sources, jobs, isLoading, error, refresh, follow } = useLiveSources(cli, reportEndedJob);
  const { data: presets = [] } = usePromise(cli.layouts, [], { onError: () => undefined });
  const isAppInstalled = useAppInstalled();

  const isSelectedRunning = jobs.some((job) => job.source.path === selectedPath);
  const { details, reset } = useSourceDetails(
    cli,
    isSelectedRunning ? null : selectedPath,
    sources.map((source) => source.path),
  );

  function reload() {
    reset();
    refresh();
  }

  function followIngest(job: TrackedJob) {
    reset();
    follow(job);
  }

  async function reportEndedJob({ jobId, sourceName }: TrackedJob) {
    reset();
    const name = oneLine(sourceName);
    let report: ReportSummary | undefined;
    try {
      report = (await cli.history(RECENT_REPORTS)).find(({ job_id }) => job_id === jobId);
    } catch (cause) {
      return showError(cause);
    }
    if (!report) {
      await showToast({ style: Toast.Style.Failure, title: `The ingest of ${name} stopped without a report` });
      return;
    }
    const { outcome, totals } = report;
    const isExpected = outcome === "verified" || outcome === "cancelled";
    const nothingCopied = totals.files > 0 && totals.existing === totals.files;
    await showToast({
      style: isExpected ? Toast.Style.Success : Toast.Style.Failure,
      title:
        outcome !== "verified"
          ? `Ingest of ${name}: ${outcome}`
          : nothingCopied
            ? `${name} was already copied`
            : `${name} is copied and verified`,
      message: outcomeSentence(report),
      primaryAction: { title: "Show Files", onAction: () => push(<ReportFiles cli={cli} jobId={jobId} />) },
    });
  }

  async function startIngest(source: Source, options?: IngestOptions) {
    const started = await withToast(`Starting ingest of ${oneLine(source.name)}`, async () => {
      if (options) return { jobId: await cli.startIngest(source.path, options) };
      const config = await cli.config();
      if (config.destinations.length === 0) return { jobId: null };
      return {
        jobId: await cli.startIngest(source.path, {
          destinations: config.destinations,
          layout: config.layout,
          eject: config.eject && source.is_volume,
        }),
      };
    });
    if (!started) return;
    if (started.jobId === null) {
      push(<IngestForm cli={cli} source={source} onStarted={followIngest} />);
      return;
    }
    await showIngestStarted();
    followIngest({ jobId: started.jobId, sourceName: source.name });
  }

  async function cancel(job: Job) {
    const isConfirmed = await confirmAlert({
      title: `Cancel the ingest of ${oneLine(job.source.name)}?`,
      message: "Finished copies stay where they are. Ingest the card again to continue.",
      icon: Icon.XMarkCircle,
      primaryAction: { title: "Cancel Ingest", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Keep Going" },
    });
    if (!isConfirmed) return;
    await withToast("Cancelling", () => cli.cancel(job.job_id));
    refresh();
  }

  const ingestFolder = (
    <Action.Push
      title="Ingest Folder…"
      icon={Icon.Folder}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<IngestForm cli={cli} onStarted={followIngest} />}
    />
  );

  const generalActions = (
    <ActionPanel.Section>
      {ingestFolder}
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={reload}
      />
      <Action title="Ingest History" icon={Icon.Clock} onAction={() => openCommand("history")} />
      <Action title="Ingest Defaults" icon={Icon.Gear} onAction={() => openCommand("defaults")} />
    </ActionPanel.Section>
  );

  const renderRow = ({ source, job }: SourceRow) => (
    <List.Item
      key={source.path}
      id={source.path}
      icon={job ? getProgressIcon(job.progress.fraction, Color.Blue) : sourceIcon(source)}
      title={oneLine(source.name) || source.path}
      keywords={source.camera?.split(" ")}
      accessories={job ? progressParts(job).map((text) => ({ text })) : sourceAccessories(source)}
      detail={
        job ? (
          <JobDetail job={job} />
        ) : (
          <SourceDetail source={source} details={details.get(source.path)} presets={presets} />
        )
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {job ? (
              <Action
                title="Cancel Ingest"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                onAction={() => cancel(job)}
              />
            ) : (
              <>
                <Action title="Ingest" icon={Icon.Download} onAction={() => startIngest(source)} />
                <Action.Push
                  title="Ingest with Options…"
                  icon={Icon.Cog}
                  target={<IngestForm cli={cli} source={source} onStarted={followIngest} />}
                />
                <Action.Push
                  title="Preview Plan"
                  icon={Icon.Eye}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                  target={
                    <PlanPreview
                      cli={cli}
                      source={source}
                      onIngest={(options) => startIngest(source, options)}
                      onStarted={followIngest}
                    />
                  }
                />
                {source.last_ingest && (
                  <Action.Push
                    title="Show Last Ingest"
                    icon={Icon.Clock}
                    shortcut={{ modifiers: ["cmd"], key: "l" }}
                    target={<ReportFiles cli={cli} jobId={source.last_ingest.job_id} />}
                  />
                )}
              </>
            )}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.ShowInFinder path={source.path} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} />
            {isAppInstalled && (
              <Action.Open
                title="Open in FrameHarbor"
                icon={Icon.AppWindow}
                target={sourceUrl(source.path)}
                shortcut={Keyboard.Shortcut.Common.Open}
              />
            )}
            {source.is_volume && !job && (
              <Action title="Eject" icon={Icon.Eject} shortcut={EJECT_SHORTCUT} onAction={() => ejectVolume(source)} />
            )}
            <Action.CopyToClipboard
              title="Copy Path"
              content={source.path}
              shortcut={Keyboard.Shortcut.Common.CopyPath}
            />
          </ActionPanel.Section>
          {generalActions}
        </ActionPanel>
      }
    />
  );

  const { cards, volumes, folders } = buildSections(sources, jobs);
  const hasRows = cards.length + volumes.length + folders.length > 0;
  const emptyText = error
    ? describeErrorForView(error)
    : { title: "No card found", description: "Connect a card and it appears here, or ingest a folder instead." };

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={hasRows}
      selectedItemId={initialPath}
      onSelectionChange={setSelectedPath}
      searchBarPlaceholder="Search cards and volumes"
    >
      {!isLoading && (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.MemoryStick}
          {...emptyText}
          actions={<ActionPanel>{generalActions}</ActionPanel>}
        />
      )}
      <List.Section title="Cards">{cards.map(renderRow)}</List.Section>
      <List.Section title="Other Volumes">{volumes.map(renderRow)}</List.Section>
      <List.Section title="Folders">{folders.map(renderRow)}</List.Section>
    </List>
  );
}

function sourceIcon(source: Source): Icon {
  if (source.is_card) return Icon.MemoryStick;
  return source.is_volume ? Icon.HardDrive : Icon.Folder;
}

function sourceAccessories({ total_bytes, last_ingest }: Source): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [];
  if (last_ingest) {
    const { label, icon, color } = OUTCOMES[last_ingest.outcome];
    accessories.push({
      icon: { source: icon, tintColor: color },
      tooltip: `Last ingest: ${label.toLowerCase()}, ${formatDateTime(last_ingest.finished_at)}`,
    });
  }
  if (total_bytes !== null) accessories.push({ text: formatBytes(total_bytes) });
  return accessories;
}

async function openCommand(name: "history" | "defaults") {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showError(error);
  }
}
