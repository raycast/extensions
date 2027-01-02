import { Action, ActionPanel, List } from "@raycast/api";

import { type City, cities, cityKeywords } from "../lib/cities";

export function CityPicker(props: { onPick: (city: City) => void }) {
  return (
    <List searchBarPlaceholder="Search cities, countries or time zones">
      {cities.map((city) => (
        <List.Item
          key={`${city.name}-${city.country}-${city.timeZone}`}
          title={city.name}
          subtitle={city.country}
          keywords={cityKeywords(city)}
          accessories={[{ text: city.timeZone }]}
          actions={
            <ActionPanel>
              <Action title="Choose City" onAction={() => props.onPick(city)} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
