import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useClaudeUsage } from "../lib/use-usage";
import {
  formatPercent,
  formatResetsIn,
  formatResetTime,
  formatTime,
  Limit,
  noLimitsMessage,
  Severity,
  summarize,
  USAGE_PAGE_URL,
  Usage,
  UsageError,
} from "../lib/usage";

const SEVERITY_COLOR: Record<Severity, Color> = {
  normal: Color.SecondaryText,
  warning: Color.Orange,
  critical: Color.Red,
};

function emptyStateFor(error: UsageError | undefined, usage: Usage | undefined) {
  if (!error) {
    const subtitle = usage ? noLimitsMessage(usage, "5-hour or 7-day limits") : "Your plan didn't report any limits";
    return <Widget.EmptyState title="No usage limits" subtitle={subtitle} />;
  }
  switch (error.kind) {
    case "not-signed-in":
      return <Widget.EmptyState title="Not signed in" subtitle={error.message} />;
    case "expired":
      return <Widget.EmptyState title="Login expired" subtitle={error.message} />;
    case "rate-limited":
      return <Widget.EmptyState title="Busy" subtitle={error.message} />;
    case "network":
      return <Widget.EmptyState title="Offline" subtitle={error.message} />;
    default:
      return <Widget.EmptyState title="Couldn't load usage" subtitle={error.message} />;
  }
}

export default function ClaudeUsage() {
  const { usage, error, isStale, isLoading, revalidate } = useClaudeUsage();
  const updated = usage ? `Updated ${formatTime(usage.fetchedAt)}` : undefined;
  const limits = usage?.limits ?? [];

  const cardActions = (
    <ActionPanel>
      <Action.OpenInBrowser title="Open Usage on Claude.ai" url={USAGE_PAGE_URL} />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
      {usage && <Action.CopyToClipboard title="Copy Usage Summary" content={summarize(usage)} />}
    </ActionPanel>
  );
  const itemActions = (
    <ActionPanel>
      <Action.OpenInBrowser title="Open Usage on Claude.ai" url={USAGE_PAGE_URL} />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
    </ActionPanel>
  );

  const shared = (limit: Limit) => {
    const resetTime = formatResetTime(limit.resetsAt);
    return {
      key: limit.id,
      id: limit.id,
      title: limit.title,
      value: formatPercent(limit.percent),
      fraction: Math.min(Math.max(limit.percent / 100, 0), 1),
      color: SEVERITY_COLOR[limit.severity],
      isStale,
      actions: itemActions,
      resetsIn: formatResetsIn(limit.resetsAt),
      tooltipParts: [resetTime && `Resets ${resetTime}`, isStale ? `Last ${updated?.toLowerCase()}` : updated],
    };
  };

  // A lone ring leaves the card mostly empty, so one limit gets a big number with its ring beside it.
  if (limits.length === 1) {
    const { key, resetsIn, tooltipParts, ...item } = shared(limits[0]);
    return (
      <Widget.Stats isLoading={isLoading} actions={cardActions}>
        <Widget.Stats.Item key={key} {...item} tooltip={[resetsIn, ...tooltipParts].filter(Boolean).join(" · ")} />
      </Widget.Stats>
    );
  }

  return (
    <Widget.Gauges isLoading={isLoading} actions={cardActions}>
      {emptyStateFor(error, usage)}
      {limits.map((limit) => {
        const { key, resetsIn, tooltipParts, ...item } = shared(limit);
        return (
          <Widget.Gauges.Item
            key={key}
            {...item}
            subtitle={resetsIn}
            tooltip={tooltipParts.filter(Boolean).join(" · ")}
          />
        );
      })}
    </Widget.Gauges>
  );
}
