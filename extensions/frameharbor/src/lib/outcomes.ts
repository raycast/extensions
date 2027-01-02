import { Color, Icon } from "@raycast/api";
import type { Outcome, ReportSummary } from "../cli/documents";
import { formatBytes, formatCount, formatDateTime, formatDuration, formatRate, oneLine, shortPath } from "./format";

export const OUTCOMES: Record<Outcome, { label: string; icon: Icon; color: Color }> = {
  verified: { label: "Verified", icon: Icon.CheckCircle, color: Color.Green },
  incomplete: { label: "Incomplete", icon: Icon.Warning, color: Color.Orange },
  failed: { label: "Failed", icon: Icon.XMarkCircle, color: Color.Red },
  cancelled: { label: "Cancelled", icon: Icon.MinusCircle, color: Color.SecondaryText },
};

export function outcomeSentence({ outcome, totals, error }: ReportSummary): string {
  switch (outcome) {
    case "verified":
      if (totals.files > 0 && totals.existing === totals.files) return "Every file was already there";
      return totals.existing > 0
        ? `${formatCount(totals.verified, "file")} copied and verified, ${totals.existing.toLocaleString("en-US")} already there`
        : `${formatCount(totals.verified, "file")} copied and verified`;
    case "incomplete":
      return `${formatCount(totals.failed, "file")} of ${totals.files.toLocaleString("en-US")} failed`;
    case "cancelled":
      return `Cancelled after ${formatCount(totals.verified, "file")}. Ingest again to continue.`;
    case "failed":
      return error ? oneLine(error) : "The ingest stopped before it finished.";
  }
}

export function summaryText(report: ReportSummary): string {
  const camera = report.source.camera ? ` (${oneLine(report.source.camera)})` : "";
  const rate = report.bytes_per_sec === null ? "" : ` at ${formatRate(report.bytes_per_sec)}`;
  return [
    `${oneLine(report.source.name)}${camera}: ${OUTCOMES[report.outcome].label}`,
    outcomeSentence(report),
    `${formatCount(report.totals.files, "file")}, ${formatBytes(report.totals.bytes)} in ${formatDuration(report.duration_secs)}${rate}`,
    `Started ${formatDateTime(report.started_at)}`,
    ...report.destinations.map(({ path }) => `To ${shortPath(path)}`),
    `Job ${report.job_id}`,
  ].join("\n");
}
