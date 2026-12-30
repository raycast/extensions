import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import type { EmptyStateIcon, ErrorPresentation } from "../lib/presentation.ts";

const STATE_ICONS: Record<EmptyStateIcon, Icon> = {
  key: Icon.Key,
  clock: Icon.Clock,
  search: Icon.MagnifyingGlass,
  warning: Icon.Warning,
  info: Icon.Info,
};

export interface EmptyStateAction {
  title: string;
  icon?: Icon;
  onAction: () => void | Promise<void>;
}

interface StateEmptyViewProps {
  icon?: EmptyStateIcon;
  title: string;
  description: string;
  primaryAction?: EmptyStateAction;
  secondaryActions?: EmptyStateAction[];
  showPreferences?: boolean;
}

async function openPreferences(): Promise<void> {
  try {
    await openExtensionPreferences();
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Open Preferences" });
  }
}

export function StateEmptyView({
  icon = "info",
  title,
  description,
  primaryAction,
  secondaryActions = [],
  showPreferences = false,
}: StateEmptyViewProps) {
  const hasActions = primaryAction !== undefined || secondaryActions.length > 0 || showPreferences;
  return (
    <List.EmptyView
      icon={STATE_ICONS[icon]}
      title={title}
      description={description}
      actions={
        hasActions ? (
          <ActionPanel>
            {primaryAction ? (
              <Action title={primaryAction.title} icon={primaryAction.icon} onAction={primaryAction.onAction} />
            ) : null}
            {secondaryActions.map((action) => (
              <Action key={action.title} title={action.title} icon={action.icon} onAction={action.onAction} />
            ))}
            {showPreferences ? (
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openPreferences} />
            ) : null}
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

interface ErrorEmptyViewProps {
  presentation: ErrorPresentation;
  onRetry?: () => void;
  onSearchJournals?: () => void;
}

export function ErrorEmptyView({ presentation, onRetry, onSearchJournals }: ErrorEmptyViewProps) {
  const primaryAction: EmptyStateAction | undefined =
    presentation.showRetry && onRetry ? { title: "Retry", icon: Icon.ArrowClockwise, onAction: onRetry } : undefined;

  const secondaryActions: EmptyStateAction[] = [];
  if (presentation.showSearchJournals && onSearchJournals) {
    secondaryActions.push({ title: "Search Journals", icon: Icon.MagnifyingGlass, onAction: onSearchJournals });
  }

  return (
    <StateEmptyView
      icon={presentation.icon}
      title={presentation.title}
      description={presentation.description}
      primaryAction={primaryAction}
      secondaryActions={secondaryActions}
      showPreferences={presentation.showPreferences}
    />
  );
}
