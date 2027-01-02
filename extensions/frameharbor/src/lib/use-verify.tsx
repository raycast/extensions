import { showToast, Toast, useNavigation } from "@raycast/api";
import { useEffect, useRef } from "react";
import type { Cli } from "../cli/client";
import type { ReportSummary } from "../cli/documents";
import { describeError } from "../cli/errors";
import { VerifyProblems } from "../components/verify-problems";
import { formatPercent, oneLine } from "./format";
import { verifyToast } from "./outcomes";

/** Re-reads one report at a time. Starting another, or leaving the view, stops the current one. */
export function useVerify(cli: Cli): (report: ReportSummary) => Promise<void> {
  const { push } = useNavigation();
  const running = useRef<AbortController | null>(null);

  useEffect(() => () => running.current?.abort(), []);

  return async (report) => {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Verifying ${oneLine(report.source.name)}`,
      primaryAction: { title: "Stop", onAction: () => controller.abort() },
    });
    try {
      const result = await cli.verify(
        report.job_id,
        (fraction) => (toast.message = formatPercent(fraction)),
        controller.signal,
      );
      toast.primaryAction = undefined;
      const outcome = verifyToast(result);
      toast.style = outcome.style;
      toast.title = outcome.title;
      toast.message = outcome.message;
      if (outcome.showProblems) push(<VerifyProblems result={result} />);
    } catch (error) {
      if (controller.signal.aborted) {
        await toast.hide();
        return;
      }
      const { title, message } = describeError(error);
      toast.style = Toast.Style.Failure;
      toast.title = title;
      toast.message = message;
      toast.primaryAction = undefined;
    }
  };
}
