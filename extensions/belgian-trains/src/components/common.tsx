import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { ApiError, describeError } from "../lib/errors";
import { plannerUrl } from "../lib/format";
import { language } from "../lib/raycast";

export function PlannerAction() {
  return (
    <Action.OpenInBrowser
      title="Open SNCB Planner"
      url={plannerUrl(language())}
      shortcut={{ modifiers: ["cmd"], key: "b" }}
    />
  );
}

export function ErrorView({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { title, description } = describeError(error);
  const kind = error instanceof ApiError ? error.kind : undefined;
  const icon = kind === "offline" ? Icon.WifiDisabled : kind === "rate-limited" ? Icon.Clock : Icon.Warning;
  return (
    <List.EmptyView
      icon={icon}
      title={title}
      description={description}
      actions={
        <ActionPanel>
          <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
          <PlannerAction />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
