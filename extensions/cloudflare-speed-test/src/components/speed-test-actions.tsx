import { Action, ActionPanel, Icon, Keyboard } from "@raycast/api";
import type { SpeedTest } from "../hooks/useSpeedTest";
import { jsonReport, textReport } from "../lib/report";
import { MetricsExplainer } from "./metrics-explainer";

export function SpeedTestActions({ test }: { test: SpeedTest }) {
  const finished = test.phase === "finished";

  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action
          title={test.isRunning ? "Restart Test" : "Run Again"}
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={test.restart}
        />
        {finished && <Action.CopyToClipboard title="Copy Results" content={textReport(test)} />}
        {finished && (
          <Action.CopyToClipboard
            title="Copy Results as JSON"
            icon={Icon.Code}
            content={jsonReport(test)}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.Push
          title="About These Metrics"
          icon={Icon.QuestionMarkCircle}
          shortcut={{ macOS: { modifiers: ["cmd"], key: "i" }, Windows: { modifiers: ["ctrl"], key: "i" } }}
          target={<MetricsExplainer />}
        />
        <Action.OpenInBrowser title="Open Cloudflare Speed Test" url="https://speed.cloudflare.com" />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
