import { Color, Icon, List } from "@raycast/api";
import type { Job, Layout, Plan, Scan, Source } from "../cli/documents";
import { describeError } from "../cli/errors";
import {
  escapeMarkdown,
  formatBytes,
  formatCount,
  formatDateRange,
  formatDuration,
  formatFiles,
  formatPercent,
  formatRate,
  oneLine,
  placeName,
  placeNames,
} from "../lib/format";
import { KINDS } from "../lib/kinds";
import { layoutLabel } from "../lib/layouts";
import { phaseLabel } from "../lib/rows";
import type { SourceDetails } from "../lib/use-source-details";

const { Label, TagList, Separator } = List.Item.Detail.Metadata;

export function JobDetail({ job }: { job: Job }) {
  const { progress } = job;
  return (
    <List.Item.Detail
      metadata={
        <List.Item.Detail.Metadata>
          <Label title={phaseLabel(job)} text={formatPercent(progress.fraction)} />
          <Label
            title="Files"
            text={`${progress.files_done.toLocaleString("en-US")} of ${formatCount(progress.files_total, "file")}`}
          />
          <Label
            title="Copied"
            text={`${formatBytes(progress.bytes_copied)} of ${formatBytes(progress.bytes_total)}`}
          />
          <Label title="Verified" text={formatBytes(progress.bytes_verified)} />
          {progress.bytes_per_sec !== null && <Label title="Speed" text={formatRate(progress.bytes_per_sec)} />}
          {progress.eta_secs !== null && <Label title="Time Left" text={formatDuration(progress.eta_secs)} />}
          {progress.current && <Label title="Current File" text={oneLine(progress.current)} />}
          <Separator />
          <Label title="Camera" text={oneLine(job.source.camera ?? "Unknown")} />
          <Label title="Destination" text={placeNames(job.destinations)} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}

interface SourceDetailProps {
  source: Source;
  details: SourceDetails | undefined;
  presets: Layout[];
}

export function SourceDetail({ source, details = {}, presets }: SourceDetailProps) {
  const { scan, plan, error } = details;
  const camera = plan?.source.camera ?? scan?.source.camera ?? source.camera;
  return (
    <List.Item.Detail
      isLoading={!plan && !error}
      markdown={error ? errorMarkdown(error) : plan && problemsMarkdown(plan)}
      metadata={
        <List.Item.Detail.Metadata>
          <Label title="Camera" text={oneLine(camera ?? "Unknown")} />
          {scan && <ScanMetadata scan={scan} />}
          {plan && <PlanMetadata plan={plan} presets={presets} />}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function ScanMetadata({ scan }: { scan: Scan }) {
  return (
    <>
      <Label title="Files" text={formatFiles(scan)} />
      {scan.captured && <Label title="Captured" text={formatDateRange(scan.captured.from, scan.captured.to)} />}
      {scan.kinds.length > 0 && (
        <TagList title="Kinds">
          {scan.kinds.map(({ kind, files }) => (
            <TagList.Item
              key={kind}
              text={`${KINDS[kind].label} ${files.toLocaleString("en-US")}`}
              color={KINDS[kind].color}
            />
          ))}
        </TagList>
      )}
      {scan.skipped.length > 0 && (
        <Label
          title="Cannot Be Copied"
          icon={{ source: Icon.Warning, tintColor: Color.Orange }}
          text={formatCount(scan.skipped.length, "item")}
        />
      )}
    </>
  );
}

function PlanMetadata({ plan, presets }: { plan: Plan; presets: Layout[] }) {
  return (
    <>
      <Separator />
      {plan.destinations.map((destination) => (
        <Label
          key={destination.path}
          title={placeName(destination.path)}
          icon={destination.enough_space ? undefined : { source: Icon.Warning, tintColor: Color.Orange }}
          text={destinationText(destination)}
        />
      ))}
      <Label title="Layout" text={oneLine(layoutLabel(plan.layout, presets))} />
    </>
  );
}

function destinationText({ copy, existing, free_bytes }: Plan["destinations"][number]): string {
  const parts = [`${copy.files.toLocaleString("en-US")} new`];
  if (existing.files > 0) parts.push(`${existing.files.toLocaleString("en-US")} already there`);
  if (free_bytes !== null) parts.push(`${formatBytes(free_bytes)} free`);
  return parts.join(", ");
}

function errorMarkdown(error: unknown): string {
  const { title, message } = describeError(error);
  return `### ${escapeMarkdown(title)}\n\n${escapeMarkdown(message)}`;
}

function problemsMarkdown({ problems }: Plan): string | undefined {
  if (problems.length === 0) return undefined;
  return ["### Before you can ingest", "", ...problems.map(({ message }) => `- ${escapeMarkdown(message)}`)].join("\n");
}
