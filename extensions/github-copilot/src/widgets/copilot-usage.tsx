import { Action, ActionPanel, Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { showFailureToast, withAccessToken } from "@raycast/utils";
import { provider } from "../lib/oauth";
import { CopilotUsage } from "../services/copilot";
import { useCopilotUsage } from "../hooks/useCopilotUsage";

type Quota = CopilotUsage["chatMessages"];

function getUsageColor(percentageUsed: number): Color {
  if (percentageUsed >= 90) {
    return Color.Red;
  }
  if (percentageUsed >= 70) {
    return Color.Orange;
  }
  return Color.Blue;
}

function formatResetDate(resetAt: string): string {
  return new Date(resetAt).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function UsageGaugeItem(props: { id: string; title: string; icon: string; quota: Quota; resetAt: string }) {
  const { id, title, icon, quota, resetAt } = props;
  const subtitle = resetAt ? `Resets ${formatResetDate(resetAt)}` : undefined;
  const gaugeIcon = { source: icon, tintColor: Color.PrimaryText };

  if (quota.limit === null) {
    return (
      <Widget.Gauges.Item
        id={id}
        title={title}
        icon={gaugeIcon}
        value="Unlimited"
        fraction={1}
        color={Color.Green}
        subtitle={subtitle}
      />
    );
  }

  return (
    <Widget.Gauges.Item
      id={id}
      title={title}
      icon={gaugeIcon}
      value={`${quota.percentageUsed.toFixed(1)}% used`}
      fraction={Math.min(quota.percentageUsed, 100) / 100}
      color={getUsageColor(quota.percentageUsed)}
      subtitle={subtitle}
    />
  );
}

function CopilotUsageWidget() {
  const preferences = getPreferenceValues<Preferences.Widgets.CopilotUsage>();
  const { usage, isLoading, error, revalidate } = useCopilotUsage();

  async function connectGitHub() {
    try {
      await provider.authorize();
      revalidate();
    } catch (error) {
      await showFailureToast(error, { title: "Could not connect to GitHub" });
    }
  }

  const hasEnabledPane = preferences.showCompletions || preferences.showChat || preferences.showAiCredits;

  return (
    <Widget.Gauges
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {error || !usage ? <Action title="Connect GitHub" icon={Icon.Link} onAction={connectGitHub} /> : null}
          <Action.OpenInBrowser url="https://github.com/settings/billing/budgets" title="Manage Paid AI Credits" />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {error ? (
        <Widget.EmptyState title="Could not load data" subtitle={error.message} />
      ) : !usage ? (
        <Widget.EmptyState title="Connect GitHub to load Copilot usage" />
      ) : usage && !hasEnabledPane ? (
        <Widget.EmptyState title="No usage panes enabled" subtitle="Choose panes in Widget Settings" />
      ) : usage ? (
        <>
          {preferences.showCompletions ? (
            <UsageGaugeItem
              id="completions"
              title="Completions"
              icon={Icon.Code}
              quota={usage.inlineSuggestions}
              resetAt={usage.allowanceResetAt}
            />
          ) : null}
          {preferences.showChat ? (
            <UsageGaugeItem
              id="chat"
              title="Chat"
              icon={Icon.Message}
              quota={usage.chatMessages}
              resetAt={usage.allowanceResetAt}
            />
          ) : null}
          {preferences.showAiCredits ? (
            <UsageGaugeItem
              id="ai-credits"
              title="AI Credits"
              icon="copilot.svg"
              quota={usage.premiumRequests}
              resetAt={usage.allowanceResetAt}
            />
          ) : null}
        </>
      ) : null}
    </Widget.Gauges>
  );
}

export default withAccessToken(provider)(CopilotUsageWidget);
