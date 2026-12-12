import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import {
  clearSnapshot,
  formatValue,
  loadWidgetData,
  readSnapshot,
  signIn,
  siteUrl,
  Snapshot,
  updatedAgo,
  WidgetData,
  writeSnapshot,
} from "../lib/logsninja";

// The manifest's interval, applied by the widget itself while its card stays on screen.
const REFRESH_MS = 15 * 60 * 1000;

type State = { data?: WidgetData; isLoading: boolean; failed: boolean };

function snapshotData(snapshot: Snapshot): WidgetData {
  return { signedIn: true, hasProject: true, items: snapshot.items };
}

// The last values, or a choice just made in Choose Metrics, are drawn at once. The card stays loading until
// fresh values arrive, so Raycast never saves it half-loaded.
function initialState(): State {
  const snapshot = readSnapshot();
  if (snapshot?.fromCommand) {
    writeSnapshot(snapshot.items, false, snapshot.at);
  }
  return { data: snapshot && snapshotData(snapshot), isLoading: true, failed: false };
}

export default function Metrics() {
  const [state, setState] = useState(initialState);
  const runs = useRef(0);
  const startedAt = useRef(0);

  // Draws a choice just made in Choose Metrics, then loads its fresh values.
  function showChoice(snapshot: Snapshot) {
    writeSnapshot(snapshot.items, false, snapshot.at);
    setState((previous) => ({ ...previous, data: snapshotData(snapshot) }));
    load();
  }

  async function load() {
    const run = ++runs.current;
    const started = Date.now();
    startedAt.current = started;
    setState((previous) => ({ ...previous, isLoading: true }));
    try {
      const data = await loadWidgetData();
      // A newer load is running, and it finishes the card.
      if (run !== runs.current) {
        return;
      }
      // A choice made in Choose Metrics during this load wins over these values.
      const latest = readSnapshot();
      if (latest?.fromCommand && latest.at >= started) {
        showChoice(latest);
        return;
      }
      if (data.signedIn) {
        writeSnapshot(data.items, false);
      } else {
        clearSnapshot();
      }
      setState({ data, isLoading: false, failed: false });
    } catch {
      if (run === runs.current) {
        setState((previous) => ({ ...previous, isLoading: false, failed: true }));
      }
    }
  }

  useEffect(() => {
    load();
    // While the card stays on screen: draw a choice made in Choose Metrics at once, and refresh the values
    // as the manifest's interval does for a hidden card.
    const timer = setInterval(() => {
      const snapshot = readSnapshot();
      if (snapshot?.fromCommand) {
        showChoice(snapshot);
      } else if (Date.now() - startedAt.current >= REFRESH_MS) {
        load();
      }
    }, 250);
    return () => clearInterval(timer);
  }, []);

  const { data, isLoading, failed } = state;

  if (data && !data.signedIn) {
    return (
      <Widget.Stats
        isLoading={isLoading}
        actions={
          <ActionPanel>
            <Action
              title="Sign in"
              icon={Icon.Person}
              onAction={async () => {
                await signIn();
                await load();
              }}
            />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Not signed in" subtitle="Sign in to see your LogsNinja metrics" />
      </Widget.Stats>
    );
  }

  const items = data?.items ?? [];
  const firstProjectId = items[0]?.projectId;
  const dashboardUrl = siteUrl(firstProjectId ? `/my/home?project_id=${firstProjectId}` : "/my/home");
  // Metrics from several projects carry their project's name, after theirs so a cut keeps the metric.
  const severalProjects = new Set(items.map((item) => item.projectId)).size > 1;

  // Stats draw each value large with its name under it; the emoji goes in front of the name.
  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Dashboard" url={dashboardUrl} />
          <Action
            title="Choose Metrics"
            icon={Icon.CheckList}
            onAction={() => launchCommand({ name: "choose-metrics", type: LaunchType.UserInitiated })}
          />
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={load} />
        </ActionPanel>
      }
    >
      {failed && !data ? (
        <Widget.EmptyState title="Couldn't load metrics" subtitle="Check your connection and reload" />
      ) : data?.signedIn && !data.hasProject ? (
        <Widget.EmptyState title="No project yet" subtitle="Create a project on LogsNinja" />
      ) : (
        <Widget.EmptyState title="No metrics" subtitle="Choose metrics to show here" />
      )}
      {items.map((item) => (
        <Widget.Stats.Item
          key={`${item.projectId}:${item.metricId}`}
          title={`${item.metric.emoji} ${item.metric.title}${severalProjects ? ` · ${item.projectName}` : ""}`}
          value={formatValue(item.metric)}
          tooltip={[item.projectName, updatedAgo(item.metric)].filter(Boolean).join(" · ")}
          isStale={failed}
        />
      ))}
    </Widget.Stats>
  );
}
