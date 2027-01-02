import { Detail, Toast, environment, showToast } from "@raycast/api";
import { useEffect } from "react";
import { SpeedTestActions } from "./components/speed-test-actions";
import { SpeedTestMetadata } from "./components/speed-test-metadata";
import { useSpeedTest } from "./hooks/useSpeedTest";
import { DARK_THEME, LIGHT_THEME } from "./lib/charts";
import { describeSkipped } from "./lib/run-state";
import { buildMarkdown } from "./lib/view";

export default function Command() {
  const test = useSpeedTest();
  const theme = environment.appearance === "dark" ? DARK_THEME : LIGHT_THEME;
  const skippedNotice = test.phase === "finished" ? describeSkipped(test.skipped) : undefined;

  useEffect(() => {
    if (skippedNotice) {
      showToast({ style: Toast.Style.Failure, title: "Some measurements were skipped" });
    }
  }, [skippedNotice]);

  return (
    <Detail
      isLoading={test.isRunning}
      markdown={buildMarkdown(test, theme, test.frame)}
      metadata={<SpeedTestMetadata state={test} />}
      actions={<SpeedTestActions test={test} />}
    />
  );
}
