import { List } from "@raycast/api";
import type { Layout, ReportSummary } from "../cli/documents";
import {
  escapeMarkdown,
  formatDateTime,
  formatDuration,
  formatFiles,
  formatRate,
  oneLine,
  shortPath,
} from "../lib/format";
import { layoutLabel } from "../lib/layouts";
import { OUTCOMES, outcomeSentence } from "../lib/outcomes";

const { Label, TagList, Separator } = List.Item.Detail.Metadata;

export function ReportDetail({ report, presets }: { report: ReportSummary; presets: Layout[] }) {
  const outcome = OUTCOMES[report.outcome];
  return (
    <List.Item.Detail
      markdown={report.outcome === "verified" ? undefined : escapeMarkdown(outcomeSentence(report))}
      metadata={
        <List.Item.Detail.Metadata>
          <TagList title="Outcome">
            <TagList.Item text={outcome.label} color={outcome.color} />
          </TagList>
          <Label title="Source" text={oneLine(report.source.name)} />
          <Label title="Camera" text={oneLine(report.source.camera ?? "Unknown")} />
          {report.name && <Label title="Shoot Name" text={oneLine(report.name)} />}
          <Label title="Files" text={formatFiles(report.totals)} />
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
