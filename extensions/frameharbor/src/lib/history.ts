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

export type FileStatus = "failed" | "verified" | "existing";

/** A file is only as good as its worst copy. */
export function fileStatus({ copies }: ReportFile): FileStatus {
  if (copies.length === 0 || copies.some(({ status }) => status === "failed")) return "failed";
  return copies.some(({ status }) => status === "verified") ? "verified" : "existing";
}

export function failuresFirst(files: ReportFile[]): ReportFile[] {
  const isFailed = (file: ReportFile) => fileStatus(file) === "failed";
  return [...files.filter(isFailed), ...files.filter((file) => !isFailed(file))];
}

export function searchFiles(files: ReportFile[], query: string): ReportFile[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return files;
  return files.filter((file) => {
    const text = `${file.path} ${file.kind} ${fileStatus(file)}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export function hasVerifyProblems({ missing, mismatched, unreachable }: VerifyResult): boolean {
  return missing.length + mismatched.length + unreachable.length > 0;
}
