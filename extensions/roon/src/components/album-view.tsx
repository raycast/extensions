import { Action, ActionPanel, Icon } from "@raycast/api";
import { useSyncExternalStore } from "react";
import { showFailure } from "../run";
import { loadHasCovers, saveHasCovers } from "../store";

// One for all lists, because Raycast does not draw a list again that another one has been opened from.
let hasCovers = false;
const listeners = new Set<() => void>();
const set = (next: boolean) => {
  hasCovers = next;
  listeners.forEach((onChange) => onChange());
};
// Albums are never in the first list, so this is there before it is needed.
loadHasCovers().then(set, () => undefined);

const listen = (onChange: () => void) => {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
};

/** Whether lists of albums show large covers side by side, as chosen last. */
export const useHasCovers = () => useSyncExternalStore(listen, () => hasCovers);

export function ToggleCovers() {
  const isOn = useHasCovers();
  const toggle = () => {
    set(!isOn);
    saveHasCovers(!isOn).catch(showFailure);
  };
  return (
    <ActionPanel.Section>
      <Action
        title={isOn ? "Show Albums as List" : "Show Albums as Covers"}
        icon={isOn ? Icon.BulletPoints : Icon.AppWindowGrid3x3}
        shortcut={{ modifiers: ["cmd", "shift"], key: "g" }}
        onAction={toggle}
      />
    </ActionPanel.Section>
  );
}
