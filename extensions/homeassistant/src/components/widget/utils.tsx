import { EntityRegistry, getEntityRegistryEntries } from "@components/hooks";
import { filterViaPreferencePatterns } from "@components/state/utils";
import { getHAWSConnection, ha } from "@lib/common";
import { filterHiddenEntities, useEntityOverrides } from "@lib/entity-overrides";
import { State } from "@lib/haapi";
import { getErrorMessage, getFriendlyName } from "@lib/utils";
import { Action, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { subscribeEntities } from "home-assistant-js-websocket";
import { useEffect, useState } from "react";

/**
 * Live states of the entities a widget is interested in.
 *
 * Unlike `useHAStates` nothing is written to the cache: all widgets would share that entry and
 * overwrite each other. The widget also renders only when one of its own entities changes,
 * not on every state change of the instance.
 *
 * @param key has to change whenever `isRelevant` selects different entities
 */
export function useWidgetStates(key: string, isRelevant: (state: State) => boolean) {
  const [states, setStates] = useState<State[]>();
  const [error, setError] = useState<unknown>();
  const { hiddenEntityIds } = useEntityOverrides();

  useEffect(() => {
    let isCancelled = false;
    let unsubscribe: (() => void) | undefined;
    let lastSignature: string | undefined;
    setError(undefined);
    async function subscribe() {
      try {
        const con = await getHAWSConnection();
        const registry = new EntityRegistry(await getEntityRegistryEntries(con));
        if (isCancelled) {
          return;
        }
        unsubscribe = subscribeEntities(con, (entities) => {
          const all = Object.values(entities) as unknown as State[];
          // the first message of a connection can be empty
          if (isCancelled || all.length === 0) {
            return;
          }
          // sorted by name, so that items keep their place when their state changes
          const relevant = all
            .filter((s) => registry.isUserVisible(s.entity_id) && isRelevant(s))
            .sort((a, b) => getFriendlyName(a).localeCompare(getFriendlyName(b)));
          const signature = relevant.map((s) => `${s.entity_id}@${s.last_updated}`).join();
          if (signature !== lastSignature) {
            lastSignature = signature;
            setStates(relevant);
          }
        });
      } catch (e) {
        if (!isCancelled) {
          setError(e);
        }
      }
    }
    subscribe();
    return () => {
      isCancelled = true;
      unsubscribe?.();
    };
  }, [key]);

  return { states: filterHiddenEntities(states, hiddenEntityIds), error, isLoading: !states && !error };
}

export function useWidgetDomainStates(...domains: string[]) {
  return useWidgetStates(domains.join(), (s) => domains.includes(s.entity_id.split(".")[0]));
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
