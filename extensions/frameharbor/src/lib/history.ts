import type { ReportFile, ReportSummary, VerifyResult } from "../cli/documents";
import { formatDayHeading } from "./format";

export interface HistoryDay {
  heading: string;
  reports: ReportSummary[];
}

/** Keeps the newest-first order the CLI returns. */
export function groupByDay(reports: ReportSummary[], now: Date): HistoryDay[] {
  const days: HistoryDay[] = [];
  for (const report of reports) {
    const heading = formatDayHeading(report.started_at, now);
    const current = days.at(-1);
    if (current?.heading === heading) current.reports.push(report);
    else days.push({ heading, reports: [report] });
  }
  return days;
}

export type FileStatus = "failed" | "incomplete" | "verified" | "existing";

export function coveredDestinations({ copies }: ReportFile): number {
  return new Set(copies.filter(({ status }) => status !== "failed").map(({ destination }) => destination)).size;
}

/** A file is only as good as its worst copy, and only complete when every destination has it. */
export function fileStatus(file: ReportFile, expectedDestinations: number): FileStatus {
  if (file.copies.some(({ status }) => status === "failed")) return "failed";
  if (file.copies.length === 0 || coveredDestinations(file) < expectedDestinations) return "incomplete";
  return file.copies.some(({ status }) => status === "verified") ? "verified" : "existing";
}

const STATUS_ORDER: Record<FileStatus, number> = {
  failed: 0,
  incomplete: 1,
  verified: 2,
  existing: 2,
};

export function failuresFirst(files: ReportFile[], expectedDestinations: number): ReportFile[] {
  return [...files].sort(
    (a, b) => STATUS_ORDER[fileStatus(a, expectedDestinations)] - STATUS_ORDER[fileStatus(b, expectedDestinations)],
  );
}

export function searchFiles(files: ReportFile[], query: string, expectedDestinations: number): ReportFile[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return files;
  return files.filter((file) => {
    const status = fileStatus(file, expectedDestinations);
    const extra = status === "incomplete" ? (coveredDestinations(file) > 0 ? "partial" : "not copied") : "";
    const text = `${file.path} ${file.kind} ${status} ${extra}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export function hasVerifyProblems({ missing, mismatched, unreachable }: VerifyResult): boolean {
  return missing.length + mismatched.length + unreachable.length > 0;
}
