import { Color, Icon, Toast } from "@raycast/api";
import type { Outcome, ReportSummary, VerifyResult } from "../cli/documents";
import { formatBytes, formatCount, formatDateTime, formatDuration, formatRate, oneLine, shortPath } from "./format";
import { hasVerifyProblems } from "./history";

export interface OutcomePresentation {
  label: string;
  icon: Icon;
  color: Color;
}

export const OUTCOMES: Record<Outcome, OutcomePresentation> = {
  verified: { label: "Verified", icon: Icon.CheckCircle, color: Color.Green },
  incomplete: { label: "Incomplete", icon: Icon.Warning, color: Color.Orange },
  failed: { label: "Failed", icon: Icon.XMarkCircle, color: Color.Red },
  cancelled: { label: "Cancelled", icon: Icon.MinusCircle, color: Color.SecondaryText },
};

export function hasAddedFiles({ added_files }: Pick<ReportSummary, "added_files">): boolean {
  return (added_files ?? 0) > 0;
}

export function reportOutcome(report: ReportSummary): OutcomePresentation {
  if (report.outcome === "verified" && hasAddedFiles(report)) {
    return { label: "New Files Uncopied", icon: Icon.Warning, color: Color.Orange };
  }
  return OUTCOMES[report.outcome];
}

function addedFilesNotice(added: number): string {
  const were = added === 1 ? "was" : "were";
  const them = added === 1 ? "it" : "them";
  return `${formatCount(added, "file")} ${were} added during the copy and not copied. Ingest again to copy ${them}.`;
}

export function outcomeSentence({ outcome, totals, error, added_files }: ReportSummary): string {
  let base: string;
  switch (outcome) {
    case "verified":
      if (totals.files > 0 && totals.existing === totals.files) {
        base = "Every file was already there";
      } else {
        base =
          totals.existing > 0
            ? `${formatCount(totals.verified, "file")} copied and verified, ${totals.existing.toLocaleString("en-US")} already there`
            : `${formatCount(totals.verified, "file")} copied and verified`;
      }
      break;
    case "incomplete": {
      const reason = error ? oneLine(error) : "";
      if (totals.failed > 0) {
        const failed = `${formatCount(totals.failed, "file")} of ${totals.files.toLocaleString("en-US")} failed`;
        base = reason ? `${failed}. ${reason}` : failed;
      } else if (reason) {
        base = reason;
      } else {
        const done = totals.verified + totals.existing;
        base = `${done.toLocaleString("en-US")} of ${formatCount(totals.files, "file")} completed`;
      }
      break;
    }
    case "cancelled":
      base = `Cancelled after ${formatCount(totals.verified, "file")}. Ingest again to continue.`;
      break;
    case "failed":
      base = error ? oneLine(error) : "The ingest stopped before it finished.";
      break;
  }

  if ((added_files ?? 0) > 0) {
    const notice = addedFilesNotice(added_files ?? 0);
    return `${base.endsWith(".") ? base : `${base}.`} ${notice}`;
  }
  return base;
}

export function endedJobToast(
  report: ReportSummary,
  sourceName: string,
): { style: Toast.Style; title: string; message: string } {
  const name = oneLine(sourceName);
  const { outcome, totals } = report;
  const added = report.added_files ?? 0;
  const nothingCopied = totals.files > 0 && totals.existing === totals.files;

  if (added > 0) {
    return {
      style: Toast.Style.Failure,
      title:
        outcome === "verified"
          ? `${name}: ${formatCount(added, "new file")} not copied`
          : `Ingest of ${name}: ${outcome}`,
      message: outcomeSentence(report),
    };
  }

  const isExpected = outcome === "verified" || outcome === "cancelled";
  return {
    style: isExpected ? Toast.Style.Success : Toast.Style.Failure,
    title:
      outcome !== "verified"
        ? `Ingest of ${name}: ${outcome}`
        : nothingCopied
          ? `${name} was already copied`
          : `${name} is copied and verified`,
    message: outcomeSentence(report),
  };
}

export function verifyToast(result: VerifyResult): {
  style: Toast.Style;
  title: string;
  message?: string;
  showProblems: boolean;
} {
  if (hasVerifyProblems(result)) {
    return {
      style: Toast.Style.Failure,
      title: "Some copies need attention",
      message: `${result.ok.toLocaleString("en-US")} of ${formatCount(result.checked, "copy", "copies")} still match`,
      showProblems: true,
    };
  }
  if (result.checked === 0) {
    return {
      style: Toast.Style.Failure,
      title: "No copies to verify",
      message: "This ingest has no verified copies to check.",
      showProblems: false,
    };
  }
  if (result.ok < result.checked) {
    return {
      style: Toast.Style.Failure,
      title: "Some copies could not be verified",
      message: `${result.ok.toLocaleString("en-US")} of ${formatCount(result.checked, "copy", "copies")} still match`,
      showProblems: false,
    };
  }
  return {
    style: Toast.Style.Success,
    title: `${formatCount(result.checked, "copy", "copies")} checked, all still match`,
    message: undefined,
    showProblems: false,
  };
}

export function summaryText(report: ReportSummary): string {
  const camera = report.source.camera ? ` (${oneLine(report.source.camera)})` : "";
  const rate = report.bytes_per_sec === null ? "" : ` at ${formatRate(report.bytes_per_sec)}`;
  return [
    `${oneLine(report.source.name)}${camera}: ${reportOutcome(report).label}`,
    outcomeSentence(report),
    `${formatCount(report.totals.files, "file")}, ${formatBytes(report.totals.bytes)} in ${formatDuration(report.duration_secs)}${rate}`,
    `Started ${formatDateTime(report.started_at)}`,
    ...report.destinations.map(({ path }) => `To ${shortPath(path)}`),
    `Job ${report.job_id}`,
  ].join("\n");
}
