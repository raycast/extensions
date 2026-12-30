import { Action, ActionPanel, environment, Icon, Keyboard, List } from "@raycast/api";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useMemo, useState } from "react";
import { airportStatus, createAirportIndex, search, type Airport } from "./search";
import { flagEmoji, PAGE_SIZE } from "./utils";

const data: { airports: Airport[]; updatedAt: string } = JSON.parse(
  readFileSync(join(environment.assetsPath, "airports.json"), "utf8"),
);
const airportIndex = createAirportIndex(data.airports);

export default function Command() {
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const airports = useMemo(() => search(airportIndex, query), [query]);

  return (
    <List
      searchBarPlaceholder="Search IATA code, airport, or city…"
      filtering={false}
      onSearchTextChange={(text) => {
        setQuery(text);
        setVisibleCount(PAGE_SIZE);
      }}
      pagination={{
        pageSize: PAGE_SIZE,
        hasMore: visibleCount < airports.length,
        onLoadMore: () => setVisibleCount((count) => count + PAGE_SIZE),
      }}
    >
      <List.EmptyView
        icon={Icon.Airplane}
        title="No airports found"
        description="Try a three-letter code such as LHR, an airport name, or a city."
      />
      <List.Section
        title={query.trim() ? "Matching Airports" : "All Airports"}
        subtitle={`${airports.length.toLocaleString()} · OurAirports · ${data.updatedAt}`}
      >
        {airports.slice(0, visibleCount).map((airport) => (
          <AirportListItem key={airport.id} airport={airport} />
        ))}
      </List.Section>
    </List>
  );
}

function AirportListItem({ airport }: { airport: Airport }) {
  const location = [airport.city, airport.country].filter(Boolean).join(", ");
  const status = airportStatus(airport);

  return (
    <List.Item
      id={airport.id}
      title={airport.iata}
      subtitle={airport.name}
      accessories={[...(status ? [{ tag: status }] : []), { text: `${location} ${flagEmoji(airport.countryCode)}` }]}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy IATA Code" content={airport.iata} />
          <Action.CopyToClipboard
            title="Copy Name to Clipboard"
            content={airport.name}
            shortcut={{ key: "c", modifiers: ["cmd"] }}
          />
          <Action.CopyToClipboard
            title="Copy Airport Details"
            content={`${airport.iata} — ${airport.name}\n${location}${airport.icao ? `\nICAO: ${airport.icao}` : ""}`}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action.OpenInBrowser
            title="Open in Google Maps"
            url={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${airport.name}, ${location}`)}`}
          />
          <Action.OpenInBrowser
            title="View on OurAirports"
            url={`https://ourairports.com/airports/${encodeURIComponent(airport.id)}/`}
          />
        </ActionPanel>
      }
    />
  );
}
