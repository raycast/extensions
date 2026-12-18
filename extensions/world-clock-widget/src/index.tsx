// Adapted from "Time-Traveling World Clock" (MIT) by marky, iwex, ridemountainpig, 0xdhrv.
import {
  Action,
  ActionPanel,
  Clipboard,
  closeMainWindow,
  getPreferenceValues,
  Icon,
  List,
  useNavigation,
} from "@raycast/api";
import { CityData, findFromCityStateProvince } from "city-timezones";
import { useEffect, useMemo, useState } from "react";
import {
  cityKey,
  dateFormatter,
  dayOfWeekFormatter,
  findLocalCity,
  flagFor,
  getIconForTime,
  localTimeZone,
  timeZoneLabel,
  loadCities,
  makeTimeFormatter,
  saveCities,
  sortCitiesByTimeZone,
  wallClock,
} from "./lib/clock";

function AddCityView({ initialCityName, onAdd }: { initialCityName?: string; onAdd: (c: CityData) => void }) {
  const { pop } = useNavigation();
  const [cityName, setCityName] = useState(initialCityName ?? "");

  const citiesLookup = useMemo(() => {
    const cities = findFromCityStateProvince(cityName);
    cities.sort((a, b) => (a.pop < b.pop ? 1 : -1));
    return cities;
  }, [cityName]);

  return (
    <List
      filtering={false}
      searchText={cityName}
      onSearchTextChange={setCityName}
      navigationTitle="Add a city"
      searchBarPlaceholder="Enter city name"
    >
      {citiesLookup.map((city, i) => (
        <List.Item
          key={i}
          title={city.city + ", " + city.country}
          subtitle={city.timezone}
          actions={
            <ActionPanel>
              <Action
                title="Add"
                onAction={() => {
                  onAdd(city);
                  pop();
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export default function Command() {
  const [searchText, setSearchText] = useState("");
  const [cities, setCities] = useState<CityData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [offsetHrs, setOffsetHrs] = useState(0);
  const [, setTick] = useState(0);
  const preferences = getPreferenceValues<Preferences>();
  const timeFormatter = makeTimeFormatter(preferences.timeFormat as "12h" | "24h" | undefined);

  useEffect(() => {
    loadCities().then((c) => {
      setCities(c);
      setIsLoading(false);
    });
  }, []);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const update = (next: CityData[]) => {
    setCities(next);
    saveCities(next);
  };

  const move = (city: CityData, by: -1 | 1) => {
    const i = cities.indexOf(city);
    const j = i + by;
    if (i < 0 || j < 0 || j >= cities.length) return;
    const next = [...cities];
    [next[i], next[j]] = [next[j], next[i]];
    update(next);
  };

  const addCityAction = (
    <Action.Push
      icon={Icon.Building}
      title="Add a City"
      shortcut={{ modifiers: ["cmd", "shift"], key: "=" }}
      target={
        <AddCityView initialCityName={searchText} onAdd={(c) => update(sortCitiesByTimeZone(cities.concat(c)))} />
      }
    />
  );

  const actions = ({ time, city }: { time: string; city?: CityData }) => (
    <ActionPanel>
      <Action
        icon={Icon.CopyClipboard}
        title="Copy Time"
        onAction={() => {
          Clipboard.copy(time);
          closeMainWindow();
        }}
      />
      <Action
        icon={Icon.Plus}
        title="Add 1 Hour"
        shortcut={{ modifiers: ["cmd"], key: "arrowRight" }}
        onAction={() => setOffsetHrs((o) => o + 1)}
      />
      <Action
        icon={Icon.Minus}
        title="Subtract 1 Hour"
        shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }}
        onAction={() => setOffsetHrs((o) => o - 1)}
      />
      <Action
        icon={Icon.Clock}
        title="Clear Hours Offset"
        shortcut={{ modifiers: ["cmd"], key: "0" }}
        onAction={() => setOffsetHrs(0)}
      />
      {addCityAction}
      {city ? (
        <ActionPanel.Section title="Widget Order">
          <Action
            icon={Icon.ArrowUp}
            title="Move City up"
            shortcut={{ modifiers: ["cmd", "opt"], key: "arrowUp" }}
            onAction={() => move(city, -1)}
          />
          <Action
            icon={Icon.ArrowDown}
            title="Move City Down"
            shortcut={{ modifiers: ["cmd", "opt"], key: "arrowDown" }}
            onAction={() => move(city, 1)}
          />
          <Action
            icon={Icon.XMarkCircle}
            title="Remove City"
            style={Action.Style.Destructive}
            shortcut={{ modifiers: ["cmd"], key: "d" }}
            onAction={() => update(cities.filter((c) => c !== city))}
          />
        </ActionPanel.Section>
      ) : null}
    </ActionPanel>
  );

  const at = new Date(Date.now() + offsetHrs * 3_600_000);
  // The saved city that matches local time is shown once, as Local Time, wherever the Mac is.
  const localCity = findLocalCity(cities, new Date());
  const cityTitle = (c: CityData) => c.city + (preferences.showFlags && flagFor(c) ? " " + flagFor(c) : "");
  const describe = (d: Date) =>
    `${dayOfWeekFormatter.format(d)}, ${dateFormatter.format(d)}, ${timeFormatter.format(d)}`;

  return (
    <List
      isLoading={isLoading}
      filtering
      searchBarPlaceholder={offsetHrs ? `Search cities (${offsetHrs > 0 ? "+" : ""}${offsetHrs}h)` : "Search cities"}
      onSearchTextChange={setSearchText}
    >
      <List.EmptyView icon={Icon.Globe} title="Add a city" actions={<ActionPanel>{addCityAction}</ActionPanel>} />
      <List.Item
        key="."
        title={`Local Time (${localCity ? cityTitle(localCity) : timeZoneLabel(localTimeZone())})`}
        subtitle={describe(at)}
        icon={getIconForTime(at)}
        actions={actions({ time: timeFormatter.format(at), city: localCity })}
      />
      {preferences.showUtc &&
        (() => {
          const d = wallClock(at, "UTC");
          return (
            <List.Item
              key="utc"
              title="UTC"
              subtitle={describe(d)}
              icon={getIconForTime(d)}
              actions={actions({ time: describe(d) })}
            />
          );
        })()}
      {cities
        .filter((c) => c !== localCity)
        .map((c) => {
          const d = wallClock(at, c.timezone);
          return (
            <List.Item
              key={cityKey(c)}
              title={cityTitle(c)}
              subtitle={describe(d)}
              icon={getIconForTime(d)}
              actions={actions({ time: describe(d), city: c })}
            />
          );
        })}
    </List>
  );
}
