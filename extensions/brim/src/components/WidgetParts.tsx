import { Action, ActionPanel, Color, Icon, Image, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { useAgents } from "../hooks/useAgents";
import { BRIM_DOWNLOAD } from "../utils/claude-api-client";
import { getReportRefreshInterval, getSummaryReport } from "../utils/usage-report";
import { agentIconPath } from "../utils/widget-data";

const OpenUsage = () => (
  <Action
    title="See Usage"
    icon={Icon.Gauge}
    onAction={() => launchCommand({ name: "see-usage", type: LaunchType.UserInitiated })}
  />
);

/** Agent logos are one color, so they follow the theme. Brim's own icon keeps its colors. */
export const agentIcon = (kind: string): Image.ImageLike => {
  const source = agentIconPath(kind);
  return source.endsWith(".svg") ? { source, tintColor: Color.PrimaryText } : source;
};

/** Limits with the actions and empty state every limits widget shares. */
export function useLimitsWidget() {
  const { agents, error, isLoading, needsSetup, withoutBrim, revalidate, setUpFeed } = useAgents();
  const empty = needsSetup
    ? { title: "Set Up Limits", subtitle: "Connect Claude Code, or install Brim" }
    : error
      ? { title: "Couldn't Load Limits", subtitle: error.message }
      : { title: "No Limits Yet", subtitle: "Add an account in Brim" };
  return {
    // A reading kept after a failed refresh is out of date too.
    agents: needsSetup ? [] : agents.map((agent) => ({ ...agent, stale: agent.stale || error !== undefined })),
    isLoading,
    empty,
    actions: (
      <ActionPanel>
        {needsSetup ? <Action title="Set up Claude Code Feed" icon={Icon.Plug} onAction={setUpFeed} /> : null}
        <OpenUsage />
        <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        {withoutBrim ? <Action.OpenInBrowser title="Install Brim" icon={Icon.Download} url={BRIM_DOWNLOAD} /> : null}
      </ActionPanel>
    ),
  };
}

const loadReport = () => getSummaryReport(false, ["daily", "weekly", "monthly"]);

/** Claude Code's tokens and cost with the actions and empty state every usage widget shares. */
export function useUsageWidget<T>(load: () => Promise<T>) {
  const { data, error, isLoading, revalidate } = useCachedPromise(load);
  useEffect(() => {
    const id = setInterval(revalidate, getReportRefreshInterval());
    return () => clearInterval(id);
  }, [revalidate]);
  return {
    data,
    error,
    isLoading,
    emptyState: (title: string, subtitle: string) => (
      <Widget.EmptyState
        title={error ? "Couldn't Load Usage" : title}
        subtitle={error ? "Refresh to try again" : subtitle}
      />
    ),
    actions: (
      <ActionPanel>
        <OpenUsage />
        <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
      </ActionPanel>
    ),
  };
}

export const useReportWidget = () => useUsageWidget(loadReport);
