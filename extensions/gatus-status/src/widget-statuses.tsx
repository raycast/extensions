import { Action, ActionPanel, Icon, launchCommand, LaunchType, openExtensionPreferences } from "@raycast/api";
import { useEffect, type ReactNode } from "react";
import { useStatuses } from "./gatus";

export function useWidgetRefresh(revalidate: () => void) {
  useEffect(() => {
    const timer = setInterval(() => revalidate(), 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);
}

export function useWidgetStatuses() {
  const { data, error, isLoading, revalidate, baseUrl } = useStatuses();
  useWidgetRefresh(revalidate);
  const emptyState = widgetEmptyState(error);
  const actions = widgetActions(baseUrl, revalidate);
  return { endpoints: error ? [] : (data ?? []), emptyState, isLoading, actions };
}

export function widgetEmptyState(error?: Error) {
  return error
    ? { title: "Cannot contact Gatus", subtitle: error.message }
    : { title: "No endpoints", subtitle: "Add endpoints to your Gatus instance." };
}

export function widgetActions(baseUrl: string, revalidate: () => void, serviceActions?: ReactNode) {
  return (
    <ActionPanel>
      <Action
        title="Open Gatus Statuses"
        icon={Icon.List}
        onAction={() => launchCommand({ name: "list-statuses", type: LaunchType.UserInitiated })}
      />
      {serviceActions}
      <Action.OpenInBrowser title="Open Dashboard" url={baseUrl} />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
      <Action title="Configure Extension" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );
}
