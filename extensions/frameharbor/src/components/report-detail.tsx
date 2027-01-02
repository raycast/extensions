import { Color, Icon, List } from "@raycast/api";
import type { Layout, ReportSummary } from "../cli/documents";
import {
  escapeMarkdown,
  formatCount,
  formatDateTime,
  formatDuration,
  formatFiles,
  formatRate,
  oneLine,
  shortPath,
} from "../lib/format";
import { layoutLabel } from "../lib/layouts";
import { hasAddedFiles, outcomeSentence, reportOutcome } from "../lib/outcomes";

const { Label, TagList, Separator } = List.Item.Detail.Metadata;

export function ReportDetail({ report, presets }: { report: ReportSummary; presets: Layout[] }) {
  const outcome = reportOutcome(report);
  const added = report.added_files ?? 0;
  const showDetailBanner = report.outcome !== "verified" || hasAddedFiles(report);
  return (
    <List.Item.Detail
      markdown={showDetailBanner ? escapeMarkdown(outcomeSentence(report)) : undefined}
      metadata={
        <List.Item.Detail.Metadata>
          <TagList title="Outcome">
            <TagList.Item text={outcome.label} color={outcome.color} />
          </TagList>
          <Label title="Source" text={oneLine(report.source.name)} />
          <Label title="Camera" text={oneLine(report.source.camera ?? "Unknown")} />
          {report.name && <Label title="Shoot Name" text={oneLine(report.name)} />}
          <Label title="Files" text={formatFiles(report.totals)} />
          {added > 0 && (
            <Label
              title="Added During Copy"
              icon={{ source: Icon.Warning, tintColor: Color.Orange }}
              text={`${formatCount(added, "file")} not copied`}
            />
          )}
          <Separator />
          {report.destinations.map((destination) => (
            <Label key={destination.path} title={shortPath(destination.path)} text={destinationText(destination)} />
          ))}
          <Label title="Layout" text={oneLine(layoutLabel(report.layout, presets))} />
          <Separator />
          <Label title="Started" text={formatDateTime(report.started_at)} />
          <Label title="Duration" text={formatDuration(report.duration_secs)} />
          {report.bytes_per_sec !== null && <Label title="Speed" text={formatRate(report.bytes_per_sec)} />}
          {report.ejected && <Label title="Card" text="Ejected when finished" />}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function destinationText({ verified, existing, failed }: ReportSummary["destinations"][number]): string {
  const parts = [`${verified.files.toLocaleString("en-US")} verified`];
  if (existing.files > 0) parts.push(`${existing.files.toLocaleString("en-US")} already there`);
  if (failed.files > 0) parts.push(`${failed.files.toLocaleString("en-US")} failed`);
  return parts.join(", ");
}
