import { Action, ActionPanel, Icon, List, useNavigation } from "@raycast/api";
import { DateTime } from "luxon";
import { useMemo, useState } from "react";

import { allZones, findZone, offsetLabel, timeText } from "./time";

type PickerZone = { iana: string; label: string; keywords: string[] };

// Every zone, searchable by city, IANA name, abbreviation (IST) or spoken name
// (Pacific). Enter pins it. When the search names a zone outright (IST, Pacific,
// UTC+5:30), that zone comes first.
export function ZonePicker(props: { pinned: string[]; clock24: boolean; onPin: (iana: string) => Promise<void> }) {
  const { pop } = useNavigation();
  const [search, setSearch] = useState("");
  const now = DateTime.utc();
  const zones = useMemo(() => allZones(), []);
  const typed = findZone(search);
  // Our own order: the exact match first (above), then names starting with what was
  // typed, then names or keywords containing it.
  const query = search.trim().toLowerCase();
  const shown = useMemo(() => {
    if (!query) return zones;
    const starts = zones.filter((z) => z.label.toLowerCase().startsWith(query));
    const contains = zones.filter(
      (z) => !starts.includes(z) && [z.label, ...z.keywords].some((k) => k.toLowerCase().includes(query)),
    );
    return [...starts, ...contains].filter((z) => z.iana !== typed?.iana);
  }, [query, zones, typed?.iana]);

  const item = (zone: PickerZone, key: string) => {
    const pinned = props.pinned.includes(zone.iana);
    return (
      <List.Item
        key={key}
        title={zone.label}
        subtitle={zone.iana === zone.label ? undefined : zone.iana}
        keywords={zone.keywords}
        accessories={[
          ...(pinned ? [{ icon: Icon.Pin, tooltip: "Pinned" }] : []),
          { text: `${timeText(now, zone.iana, props.clock24)} · ${offsetLabel(now.setZone(zone.iana))}` },
        ]}
        actions={
          <ActionPanel>
            {pinned ? (
              <Action title="Already Pinned" icon={Icon.Pin} onAction={pop} />
            ) : (
              <Action
                title={`Pin ${zone.label}`}
                icon={Icon.Pin}
                onAction={async () => {
                  // The pinned zone showing in the list is the confirmation; a failed
                  // save shows its own failure toast.
                  await props.onPin(zone.iana);
                  pop();
                }}
              />
            )}
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      filtering={false}
      searchText={search}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="A city, a zone, IST or UTC+5:30"
    >
      {typed && (
        <List.Section title="Best Match">
          {item({ iana: typed.iana, label: typed.label, keywords: [search] }, `best-${typed.iana}`)}
        </List.Section>
      )}
      <List.Section title={query ? "Matches" : "Every Zone"}>{shown.map((zone) => item(zone, zone.iana))}</List.Section>
    </List>
  );
}
