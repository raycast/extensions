import { useVisibleHAStates } from "@components/hooks";
import { filterViaPreferencePatterns } from "@components/state/utils";
import { ha } from "@lib/common";
import { State } from "@lib/haapi";
import { getErrorMessage } from "@lib/utils";
import { Action, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";

/**
 * Entity states for widgets. After a connection error no states are returned,
 * so that a card never presents cached values as current ones.
 */
export function useWidgetStates() {
  const { states, error, isLoading } = useVisibleHAStates();
  return { states: error ? undefined : states, error, isLoading };
}

/**
 * Applies the widget preferences "includedEntities" and "excludedEntities"
 */
export function selectStates(states: State[] | undefined, mainPattern: string[]): State[] {
  const selected = filterViaPreferencePatterns(states, mainPattern) ?? [];
  // overlapping include patterns match an entity more than once, but item ids have to be unique
  return [...new Map(selected.map((s) => [s.entity_id, s])).values()];
}

export function WidgetEmptyState({ error, title, subtitle }: { error?: unknown; title: string; subtitle?: string }) {
  return error ? (
    <Widget.EmptyState title="Can't reach Home Assistant" subtitle={getErrorMessage(error)} />
  ) : (
    <Widget.EmptyState title={title} subtitle={subtitle} />
  );
}

export function OpenCommandAction({ name, title }: { name: string; title: string }) {
  return (
    <Action
      title={title}
      icon={Icon.AppWindowList}
      onAction={() => launchCommand({ name, type: LaunchType.UserInitiated })}
    />
  );
}

export function OpenInHomeAssistantAction({ path, title }: { path: string; title?: string }) {
  return <Action.OpenInBrowser title={title ?? "Open in Home Assistant"} url={ha.navigateUrl(path)} />;
}

export function historyPath(state: State) {
  return `history?entity_id=${state.entity_id}`;
}
