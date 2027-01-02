import { Action, ActionPanel, Icon, List, useNavigation } from "@raycast/api";
import { ReactNode } from "react";
import { stationLabels } from "../lib/stations";
import type { Station } from "../lib/types";

interface SectionsProps {
  favorites: Station[];
  others: Station[];
  home?: Station;
  actions: (station: Station) => ReactNode;
  subtitle?: string;
}

/** Searchable station rows, favorites first. Both station labels are search keywords. */
export function StationSections({ favorites, others, home, actions, subtitle }: SectionsProps) {
  const item = (station: Station) => (
    <List.Item
      key={station.id}
      id={station.id}
      icon={station.id === home?.id ? Icon.House : Icon.Pin}
      title={station.name}
      subtitle={station.standardName === station.name ? undefined : station.standardName}
      keywords={stationLabels(station)}
      actions={actions(station)}
    />
  );
  return (
    <>
      {favorites.length > 0 && <List.Section title="Favorites">{favorites.map(item)}</List.Section>}
      <List.Section title="All Stations" subtitle={subtitle}>
        {others.map(item)}
      </List.Section>
    </>
  );
}

interface PickerProps {
  title: string;
  favorites: Station[];
  others: Station[];
  home?: Station;
  onSelect: (stationId: string) => void;
}

/** Pushed on top of a screen; returns to it once a station is selected. */
export function StationPicker({ title, onSelect, ...stations }: PickerProps) {
  const { pop } = useNavigation();
  return (
    <List navigationTitle={title} searchBarPlaceholder="Search stations">
      <StationSections
        {...stations}
        actions={(station) => (
          <ActionPanel>
            <Action
              title="Select Station"
              icon={Icon.Checkmark}
              onAction={() => {
                onSelect(station.id);
                pop();
              }}
            />
          </ActionPanel>
        )}
      />
    </List>
  );
}
