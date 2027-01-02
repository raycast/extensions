import { randomUUID } from "node:crypto";

import {
  Action,
  ActionPanel,
  Alert,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useState } from "react";

import { AddClockForm } from "./components/add-clock-form";
import { CityPicker } from "./components/city-picker";
import { LabelForm } from "./components/label-form";
import { type City, searchCities, searchable } from "./lib/cities";
import { type Clock, MAX_CLOCKS, moveClock, useClocks } from "./lib/clocks";
import { useClockSettings, useCurrentMinute } from "./lib/hooks";
import { readClock } from "./lib/time";

const CITY_SEARCH_DELAY_MS = 200;

function matchesClock(clock: Clock, query: string) {
  const needle = searchable(query.trim());
  return searchable(clock.label).includes(needle) || searchable(clock.timeZone).includes(needle);
}

function useDebouncedCityQuery(query: string) {
  const [debouncedQuery, setDebouncedQuery] = useState(query);
  useEffect(() => {
    if (!query.trim()) {
      setDebouncedQuery(query);
      return;
    }
    const timeout = setTimeout(() => setDebouncedQuery(query), CITY_SEARCH_DELAY_MS);
    return () => clearTimeout(timeout);
  }, [query]);
  return debouncedQuery;
}

export default function ManageClocks() {
  const { value: clocks = [], setValue: setClocks, isLoading: isLoadingClocks } = useClocks();
  const { data: settings, isLoading: isLoadingSettings } = useClockSettings();
  const now = useCurrentMinute();
  const localTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { push, pop } = useNavigation();
  const [searchText, setSearchText] = useState("");
  const cityQuery = useDebouncedCityQuery(searchText);
  const citySearchSettled = cityQuery === searchText;

  const visibleClocks = clocks.filter((clock) => matchesClock(clock, searchText));
  const waitingForCities = searchText.trim() !== "" && visibleClocks.length === 0 && !citySearchSettled;
  const citySuggestions = visibleClocks.length === 0 && citySearchSettled ? searchCities(cityQuery) : [];

  function accessoriesFor(timeZone: string): List.Item.Accessory[] {
    if (!settings) {
      return [];
    }
    const reading = readClock(now, timeZone, localTimeZone, settings.hourCycle, settings.locale);
    return [{ text: reading.relativeDay }, { text: reading.time, tooltip: reading.fullDate }];
  }

  function hasRoomForClock() {
    if (clocks.length < MAX_CLOCKS) {
      return true;
    }
    showToast({ style: Toast.Style.Failure, title: `You can have up to ${MAX_CLOCKS} Clocks` });
    return false;
  }

  async function saveNewClock(clock: Omit<Clock, "id">) {
    await setClocks([...clocks, { id: randomUUID(), ...clock }]);
    setSearchText("");
  }

  function addClock() {
    if (!hasRoomForClock()) {
      return;
    }
    push(
      <AddClockForm
        onSubmit={async (clock) => {
          await saveNewClock(clock);
          pop();
        }}
      />,
    );
  }

  async function addCity(city: City) {
    if (hasRoomForClock()) {
      await saveNewClock({ label: city.name, timeZone: city.timeZone });
    }
  }

  function addCityWithLabel(city: City) {
    if (!hasRoomForClock()) {
      return;
    }
    push(
      <LabelForm
        initialLabel={city.name}
        onSubmit={async (label) => {
          await saveNewClock({ label, timeZone: city.timeZone });
          pop();
        }}
      />,
    );
  }

  async function updateClock(id: string, changes: Partial<Omit<Clock, "id">>) {
    await setClocks(clocks.map((clock) => (clock.id === id ? { ...clock, ...changes } : clock)));
    pop();
  }

  const addClockAction = (
    <Action title="Add Clock" icon={Icon.Plus} shortcut={Keyboard.Shortcut.Common.New} onAction={addClock} />
  );

  return (
    <List
      isLoading={isLoadingClocks || isLoadingSettings || waitingForCities}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search your Clocks, or type a city to add"
    >
      <List.EmptyView
        title={!searchText.trim() ? "No Clocks yet" : citySearchSettled ? "No matching cities" : "Searching cities"}
        description="Add a Clock to see the time there"
        actions={<ActionPanel>{addClockAction}</ActionPanel>}
      />
      {visibleClocks.map((clock) => {
        const index = clocks.indexOf(clock);
        return (
          <List.Item
            key={clock.id}
            title={clock.label}
            subtitle={clock.timeZone}
            accessories={accessoriesFor(clock.timeZone)}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action
                    title="Edit Label"
                    icon={Icon.Pencil}
                    onAction={() =>
                      push(
                        <LabelForm initialLabel={clock.label} onSubmit={(label) => updateClock(clock.id, { label })} />,
                      )
                    }
                  />
                  <Action
                    title="Change Time Zone"
                    icon={Icon.Globe}
                    onAction={() =>
                      push(<CityPicker onPick={(city) => updateClock(clock.id, { timeZone: city.timeZone })} />)
                    }
                  />
                  {addClockAction}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    // eslint-disable-next-line @raycast/prefer-title-case -- must match "Move Down"
                    title="Move Up"
                    icon={Icon.ArrowUp}
                    shortcut={Keyboard.Shortcut.Common.MoveUp}
                    onAction={() => setClocks(moveClock(clocks, index, -1))}
                  />
                  <Action
                    title="Move Down"
                    icon={Icon.ArrowDown}
                    shortcut={Keyboard.Shortcut.Common.MoveDown}
                    onAction={() => setClocks(moveClock(clocks, index, 1))}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    title="Delete Clock"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={async () => {
                      if (
                        await confirmAlert({
                          title: "Delete Clock?",
                          message: `This removes ${clock.label}.`,
                          primaryAction: { title: "Delete Clock", style: Alert.ActionStyle.Destructive },
                        })
                      ) {
                        await setClocks(clocks.filter(({ id }) => id !== clock.id));
                      }
                    }}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
      <List.Section title="Add a Clock">
        {citySuggestions.map((city) => (
          <List.Item
            key={`${city.name}-${city.country}-${city.timeZone}`}
            icon={Icon.Plus}
            title={city.name}
            subtitle={city.country}
            accessories={accessoriesFor(city.timeZone)}
            actions={
              <ActionPanel>
                <Action title="Add Clock" icon={Icon.Plus} onAction={() => addCity(city)} />
                <Action title="Add with Custom Label" icon={Icon.Pencil} onAction={() => addCityWithLabel(city)} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
