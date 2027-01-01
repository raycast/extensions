import { Action, ActionPanel, environment, Icon, Keyboard, List } from "@raycast/api";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useMemo, useState } from "react";
import { createAirlineIndex, search, type Airline } from "./search";
import { flagEmoji, PAGE_SIZE } from "./utils";

const data: { airlines: Airline[]; updatedAt: string } = JSON.parse(
  readFileSync(join(environment.assetsPath, "airlines.json"), "utf8"),
);
const airlineIndex = createAirlineIndex(data.airlines);

export default function Command() {
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const airlines = useMemo(() => search(airlineIndex, query), [query]);

  return (
    <List
      searchBarPlaceholder="Search IATA code, airline, or country…"
      filtering={false}
      onSearchTextChange={(text) => {
        setQuery(text);
        setVisibleCount(PAGE_SIZE);
      }}
      pagination={{
        pageSize: PAGE_SIZE,
        hasMore: visibleCount < airlines.length,
        onLoadMore: () => setVisibleCount((count) => count + PAGE_SIZE),
      }}
    >
      <List.EmptyView
        icon={Icon.Airplane}
        title="No airlines found"
        description="Try a two-character code such as B6, an airline name, or a callsign."
      />
      <List.Section
        title={query.trim() ? "Matching Airlines" : "All Airlines"}
        subtitle={`${airlines.length.toLocaleString()} · Wikidata · ${data.updatedAt}`}
      >
        {airlines.slice(0, visibleCount).map((airline) => (
          <AirlineListItem key={`${airline.id}-${airline.iata}`} airline={airline} />
        ))}
      </List.Section>
    </List>
  );
}

function AirlineListItem({ airline }: { airline: Airline }) {
  const details = [
    `${airline.iata} — ${airline.name}`,
    airline.country,
    airline.icao && `ICAO: ${airline.icao}`,
    airline.callsign && `Callsign: ${airline.callsign}`,
    airline.defunct && "Defunct",
  ].filter(Boolean);

  return (
    <List.Item
      id={`${airline.id}-${airline.iata}`}
      title={airline.iata}
      subtitle={airline.name}
      accessories={[
        ...(airline.defunct ? [{ tag: "Defunct" }] : []),
        { text: `${airline.country} ${flagEmoji(airline.countryCode)}`.trim() },
      ]}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy IATA Code" content={airline.iata} />
          <Action.CopyToClipboard
            title="Copy Name to Clipboard"
            content={airline.name}
            shortcut={{ key: "c", modifiers: ["cmd"] }}
          />
          <Action.CopyToClipboard
            title="Copy Airline Details"
            content={details.join("\n")}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          {airline.website && <Action.OpenInBrowser title="Open Website" url={airline.website} />}
          <Action.OpenInBrowser title="View on Wikidata" url={`https://www.wikidata.org/wiki/${airline.id}`} />
        </ActionPanel>
      }
    />
  );
}
