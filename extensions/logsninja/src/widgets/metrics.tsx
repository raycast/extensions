import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearSnapshot,
  formatValue,
  loadWidgetData,
  readSnapshot,
  signIn,
  siteUrl,
  updatedAgo,
  WidgetData,
  writeSnapshot,
} from "../lib/logsninja";

type State = { data?: WidgetData; isLoading: boolean; failed: boolean };

// A choice just made in Choose Metrics is drawn at once, then refreshed. Otherwise the last values are drawn
// while fresh ones load.
function initialState(): State {
  const snapshot = readSnapshot();
  if (!snapshot) {
    return { isLoading: true, failed: false };
  }
  if (snapshot.fromCommand) {
    writeSnapshot(snapshot.items, false, snapshot.at);
  }
  return {
    data: { signedIn: true, hasProject: true, items: snapshot.items },
    isLoading: !snapshot.fromCommand,
    failed: false,
  };
}

export default function Metrics() {
  const [state, setState] = useState(initialState);
  const shownAt = useRef(readSnapshot()?.at ?? 0);

  const load = useCallback(async () => {
    const startedAt = Date.now();
    try {
      const data = await loadWidgetData();
      // Something newer was drawn meanwhile, such as a choice made in Choose Metrics: the load it started wins.
      const latest = readSnapshot();
      if (latest && latest.at >= startedAt) {
        return;
      }
      if (data.signedIn) {
        writeSnapshot(data.items, false);
      } else {
        clearSnapshot();
      }
      shownAt.current = readSnapshot()?.at ?? 0;
      setState({ data, isLoading: false, failed: false });
    } catch {
      setState((previous) => ({ ...previous, isLoading: false, failed: true }));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // While the card stays on screen, pick up a choice made in Choose Metrics in the meantime.
  useEffect(() => {
    const timer = setInterval(() => {
      const snapshot = readSnapshot();
      if (snapshot?.fromCommand && snapshot.at > shownAt.current) {
        shownAt.current = snapshot.at;
        writeSnapshot(snapshot.items, false, snapshot.at);
        setState((previous) => ({ ...previous, data: { signedIn: true, hasProject: true, items: snapshot.items } }));
        load();
      }
    }, 250);
    return () => clearInterval(timer);
  }, [load]);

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
  // Metrics from several projects carry their project's name, after theirs so a cut keeps the metric.
  const severalProjects = new Set(items.map((item) => item.projectId)).size > 1;
  const firstProjectId = items[0]?.projectId;
  const dashboardUrl = siteUrl(firstProjectId ? `/my/home?project_id=${firstProjectId}` : "/my/home");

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
