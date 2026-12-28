import { State } from "@lib/haapi";
import { getFriendlyName } from "@lib/utils";
import { Action, ActionPanel, Icon } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { selectStates } from "./utils";

/**
 * Entities picked for a widget. Widget preferences cannot list the entities of an instance,
 * so the choice is made with actions and kept in the cache, which widgets and commands share.
 */
export function useWidgetSelection(widget: string) {
  return useCachedState<string[]>(widget, [], { cacheNamespace: "widget-selection" });
}

export function toggleSelection(selected: string[], entityID: string): string[] {
  return selected.includes(entityID) ? selected.filter((id) => id !== entityID) : [...selected, entityID];
}

/**
 * The picked entities in the order they were picked. Without a choice the widget preferences apply.
 */
export function pickStates(states: State[] | undefined, mainPattern: string[], selected: string[]): State[] {
  if (selected.length === 0) {
    return selectStates(states, mainPattern);
  }
  return selected.flatMap((id) => states?.find((s) => s.entity_id === id) ?? []);
}

export function EntityPickerSubmenu(props: {
  title: string;
  candidates: State[] | undefined;
  selected: string[];
  onChange: (selected: string[]) => void;
  /** Ids of the entities shown when nothing is picked, only for widgets which show a single one */
  current?: string;
  multiple?: boolean;
}) {
  const { selected, current, multiple } = props;
  const candidates = [...(props.candidates ?? [])].sort((a, b) => getFriendlyName(a).localeCompare(getFriendlyName(b)));
  const names = candidates.map(getFriendlyName);
  const isChecked = (id: string) => (multiple ? selected.includes(id) : id === current);
  return (
    <ActionPanel.Submenu title={props.title} icon={Icon.CheckList}>
      {selected.length > 0 && (
        <Action title="Reset to Default" icon={Icon.ArrowCounterClockwise} onAction={() => props.onChange([])} />
      )}
      {candidates.map((s, index) => {
        const name = names[index];
        const isAmbiguous = names.indexOf(name) !== names.lastIndexOf(name);
        return (
          <Action
            key={s.entity_id}
            title={isAmbiguous ? `${name} (${s.entity_id})` : name}
            icon={isChecked(s.entity_id) ? Icon.CheckCircle : Icon.Circle}
            onAction={() => props.onChange(multiple ? toggleSelection(selected, s.entity_id) : [s.entity_id])}
          />
        );
      })}
    </ActionPanel.Submenu>
  );
}
