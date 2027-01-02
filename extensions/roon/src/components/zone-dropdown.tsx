import { Icon, List } from "@raycast/api";
import { useEffect, useState, useSyncExternalStore } from "react";
import { refreshMenuBar, showFailure } from "../run";
import type { useRoon } from "../use-roon";
import type { Zone } from "../view";
import { isSilent } from "../volume";
import { type ZoneChoice, zoneChoices } from "../zone-choices";

type Current = Pick<ReturnType<typeof useRoon>, "zone" | "chosen" | "choose"> & { zones: Zone[] };
export type CurrentZone = { get: () => Current; listen: (onChange: () => void) => () => void };

// Raycast does not draw a list again that has been opened from another one when that one changes, so each list listens
// for the zone itself. When nothing is known any more, after a while without a connection, the last one stays.
export function useCurrentZone({ zones, zone, chosen, choose }: ReturnType<typeof useRoon>): CurrentZone {
  const [state] = useState(() => {
    let current: Current = { zones: [], zone, chosen, choose };
    const listeners = new Set<() => void>();
    return {
      get: () => current,
      set: (next: Current) => {
        current = next;
      },
      tell: () => listeners.forEach((onChange) => onChange()),
      listen: (onChange: () => void) => {
        listeners.add(onChange);
        return () => listeners.delete(onChange);
      },
    };
  });
  if (zones) state.set({ zones, zone, chosen, choose });
  useEffect(state.tell);
  return state;
}

/** Shows where music from this list will play, and changes it for all commands, like Select Zone. */
export function ZoneDropdown({ current }: { current: CurrentZone }) {
  const { zones, zone, chosen, choose } = useSyncExternalStore(current.listen, current.get);
  if (zones.length < 2 && !chosen) return null;

  const choices = zoneChoices(zones, zone, chosen);
  const [{ value: selected }] = choices;
  const icon = ({ zone, isMissing }: ZoneChoice) =>
    isMissing ? Icon.Warning : !zone ? Icon.Wand : isSilent(zone) ? Icon.SpeakerOff : Icon.Speaker;
  const select = (value: string) => {
    const next = choices.find((item) => item.value === value);
    if (next && value !== selected) choose(next.zone).then(refreshMenuBar, showFailure);
  };
  return (
    <List.Dropdown tooltip="Zone" placeholder="Filter zones" value={selected} onChange={select}>
      {choices.map((item) => (
        <List.Dropdown.Item key={item.value} value={item.value} title={item.title} icon={icon(item)} />
      ))}
    </List.Dropdown>
  );
}
