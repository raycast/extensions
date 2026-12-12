import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { openFullDiskAccessSettings } from "./feedback.ts";
import { diagnose, type Check } from "./lib/diagnostics.ts";
import { readKeepList } from "./keep-list.ts";
import { previewDetailed, previewSample } from "./summary-panel.ts";
import { loadStatistics } from "./statistics.ts";

/**
 * Combine read-only system checks with stored numeric timings. Corrupt optional data
 * does not hide live check results.
 */
async function load(): Promise<Check[]> {
  const [checks, rules, stats] = await Promise.all([
    diagnose(),
    readKeepList().catch(() => null),
    loadStatistics().catch(() => null),
  ]);
  checks.push({
    name: "App protection",
    detail: rules ? `${rules.length} protected` : "Cannot read kept apps",
    status: rules ? "ok" : "error",
  });
  if (!stats)
    checks.push({
      name: "Statistics",
      detail: "Unreadable",
      status: "warning",
    });
  else if (stats.runs > 0)
    checks.push(
      {
        name: "Last recorded engine time",
        detail: `${stats.lastEngineMs} ms`,
        status: "ok",
      },
      {
        name: "Last recorded command through clearing",
        detail: `${stats.lastCommandMs} ms`,
        status: "ok",
      },
    );
  if (stats?.trace) {
    const trace = stats.trace;
    checks.push(
      {
        name: "Checks before clearing",
        detail: trace.preflightMs + " ms",
        status: "ok",
      },
      {
        name: "Database clear",
        detail: trace.databaseMs + " ms",
        status: "ok",
      },
      {
        name: "Delivered archives update",
        detail: trace.archivesMs + " ms",
        status: "ok",
      },
      {
        name: "Refresh strategy",
        detail:
          trace.refresh === "full"
            ? "All services"
            : trace.refresh === "interface"
              ? "UI only · background services reused"
              : "Skipped",
        status: "ok",
      },
    );
    const labels = [
      "Notification Center UI",
      "Notification agent",
      "Delivery service",
    ];
    for (const [i, step] of trace.services.entries()) {
      checks.push({
        name: labels[i],
        detail: (step.ok ? "" : "Failed · ") + step.ms + " ms",
        status: !step.ok ? "error" : step.ms > 1000 ? "warning" : "ok",
      });
    }
  }
  return checks;
}

/**
 * Display diagnostics with safe preview actions. No clear or service restart is
 * reachable here.
 */
export default function Command(): React.JSX.Element {
  const { data, isLoading, revalidate, error } = usePromise(load);
  const actions = (
    <ActionPanel>
      <Action
        title="Run Checks Again"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
      <Action
        title="Preview Detailed Feedback"
        icon={Icon.Eye}
        onAction={previewDetailed}
      />
      <Action
        title="Preview Peek"
        icon={Icon.Bell}
        onAction={() => previewSample("peek")}
      />
      <Action
        title="Preview Activity Chart"
        icon={Icon.LineChart}
        onAction={() => previewSample("activity")}
      />
      <Action
        title="Open Privacy Settings"
        icon={Icon.Gear}
        onAction={openFullDiskAccessSettings}
      />
    </ActionPanel>
  );
  const split =
    data?.findIndex((row) => row.name === "Last recorded engine time") ?? -1;
  /**
   * Pair each status color with a symbol and text so warnings are not communicated by
   * color alone.
   */
  function item(check: Check): React.JSX.Element {
    return (
      <List.Item
        key={check.name}
        title={check.name}
        accessories={[{ text: check.detail }]}
        icon={{
          source: check.status === "ok" ? Icon.CheckCircle : Icon.Warning,
          tintColor:
            check.status === "ok"
              ? Color.Green
              : check.status === "error"
                ? Color.Red
                : Color.Orange,
        }}
        actions={actions}
      />
    );
  }
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter diagnostic checks">
      {error && (
        <List.EmptyView
          title="Could not finish diagnostics"
          icon={Icon.Warning}
          actions={actions}
        />
      )}
      <List.Section
        title="Read-only checks"
        subtitle="No notifications cleared"
      >
        {(split < 0 ? data : data?.slice(0, split))?.map(item)}
      </List.Section>
      {split >= 0 && (
        <List.Section title="Last recorded run" subtitle="Timings by step">
          {data?.slice(split).map(item)}
        </List.Section>
      )}
    </List>
  );
}
