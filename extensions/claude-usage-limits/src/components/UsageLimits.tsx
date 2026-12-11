import { List, Icon, Color, Action, ActionPanel, showToast, Toast } from "@raycast/api";
import { getProgressIcon, useCachedPromise, useCachedState } from "@raycast/utils";
import { Fragment, ReactNode, useEffect } from "react";
import { getReportRefreshInterval } from "../utils/usage-report";
import { applyAgentOrder, boldText, fetchBrimAgents, moveAgent } from "../utils/brim-agents";
import { FeedSetupNeeded, installFeed } from "../utils/claude-feed";
import { calculateEstimatedUsage, formatResetTime } from "../utils/usage-limits-formatter";
import { reserveValueWidths } from "../utils/reserve-value-width";
import { ErrorMetadata } from "./ErrorMetadata";

const BRIM_DOWNLOAD = "https://github.com/tapariapurv/brim/releases/latest/download/Brim.dmg";

const levelColor = (percent: number) => (percent >= 90 ? Color.Red : percent >= 70 ? Color.Orange : Color.Green);

export function UsageLimits() {
  const { data, isLoading, error, revalidate } = useCachedPromise(fetchBrimAgents);
  useEffect(() => {
    const id = setInterval(revalidate, getReportRefreshInterval());
    return () => clearInterval(id);
  }, [revalidate]);
  const [order, setOrder] = useCachedState<string[]>("agent-order", []);
  const agents = applyAgentOrder(data ?? [], order);
  const ids = agents.map((agent) => agent.id);
  const needsSetup = error instanceof FeedSetupNeeded;
  // Without Brim, the feed's Claude Code reading is the only agent.
  const withoutBrim = needsSetup || (agents.length === 1 && agents[0].id === "claude-code");

  const setUpFeed = async () => {
    try {
      await installFeed();
      await showToast({ title: "Feed Set Up", message: "Limits appear after Claude Code's next reply." });
      revalidate();
    } catch (setupError) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn't Set Up the Feed",
        message: setupError instanceof Error ? setupError.message : String(setupError),
      });
    }
  };

  const renderDetailMetadata = (): ReactNode => {
    if (agents.length === 0) {
      return (
        <ErrorMetadata
          error={error}
          isLoading={isLoading}
          noDataMessage="No agents connected"
          noDataSubMessage="Add an account in Brim"
        />
      );
    }
    return (
      <List.Item.Detail.Metadata>
        {agents.map((agent, index) => (
          <Fragment key={agent.id}>
            {index > 0 ? <List.Item.Detail.Metadata.Label title=" " /> : null}
            <List.Item.Detail.Metadata.Label
              title={boldText(agent.name)}
              text={agent.stale ? "May Be Stale" : (agent.plan ?? undefined)}
            />
            {agent.limits.map((limit) => {
              const percent = limit.utilization;
              const estimate =
                percent === null || limit.windowHours === null
                  ? null
                  : calculateEstimatedUsage(percent, limit.resetsAt, limit.windowHours);
              return (
                <Fragment key={limit.key}>
                  <List.Item.Detail.Metadata.Label
                    title={limit.label}
                    icon={
                      percent === null ? undefined : getProgressIcon(Math.min(percent, 100) / 100, levelColor(percent))
                    }
                    text={percent === null ? (limit.value ?? "") : `${percent.toFixed(0)}% Used`}
                  />
                  {limit.resetsAt ? (
                    <List.Item.Detail.Metadata.Label title="Resets By" text={formatResetTime(limit.resetsAt)} />
                  ) : null}
                  {estimate === null ? null : (
                    <List.Item.Detail.Metadata.TagList title="On Pace For">
                      <List.Item.Detail.Metadata.TagList.Item
                        text={`${estimate.toFixed(0)}%`}
                        color={levelColor(estimate)}
                      />
                    </List.Item.Detail.Metadata.TagList>
                  )}
                </Fragment>
              );
            })}
            <List.Item.Detail.Metadata.Separator />
          </Fragment>
        ))}
      </List.Item.Detail.Metadata>
    );
  };

  return (
    <List.Item
      id="usage-limits"
      title="Usage Limits"
      icon={Icon.Gauge}
      detail={<List.Item.Detail isLoading={isLoading} metadata={reserveValueWidths(renderDetailMetadata())} />}
      actions={
        <ActionPanel>
          {needsSetup ? <Action title="Set up Claude Code Feed" icon={Icon.Plug} onAction={setUpFeed} /> : null}
          <Action title="Refresh Usage Limits" icon={Icon.ArrowClockwise} onAction={revalidate} />
          {withoutBrim ? <Action.OpenInBrowser title="Install Brim" icon={Icon.Download} url={BRIM_DOWNLOAD} /> : null}
          {agents.length > 1 ? (
            <>
              <ActionPanel.Submenu title="Move Agent up" icon={Icon.ArrowUp}>
                {agents.map((agent) => (
                  <Action key={agent.id} title={agent.name} onAction={() => setOrder(moveAgent(ids, agent.id, -1))} />
                ))}
              </ActionPanel.Submenu>
              <ActionPanel.Submenu title="Move Agent Down" icon={Icon.ArrowDown}>
                {agents.map((agent) => (
                  <Action key={agent.id} title={agent.name} onAction={() => setOrder(moveAgent(ids, agent.id, 1))} />
                ))}
              </ActionPanel.Submenu>
            </>
          ) : null}
        </ActionPanel>
      }
    />
  );
}
