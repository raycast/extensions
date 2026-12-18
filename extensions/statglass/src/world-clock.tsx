// World Clock: what time it is in the cities the user has picked.
import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  LocalStorage,
  Toast,
  getPreferenceValues,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useLocalStorage } from "@raycast/utils";
import { useCallback, useEffect, useState } from "react";
import {
  type City,
  type ClockFormat,
  aheadText,
  clockTime,
  findPlaces,
  isDay,
  isZone,
  moved,
  parseCities,
} from "./core/clocks";

const KEY = "cities";
const readStyle = (): ClockFormat => (getPreferenceValues<Preferences.WorldClock>().clockFormat === "24" ? "24" : "12");
const HOME = (() => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone && isZone(zone) ? zone : "UTC";
})();

/** The current minute. Changes as the minute does. */
function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setTimeout(() => setNow(Date.now()), 60_000 - (Date.now() % 60_000) + 20);
    return () => clearTimeout(timer);
  }, [now]);
  return now;
}

function useCities() {
  // Stored as JSON, as useLocalStorage writes it; checked again here, since anything could have saved it.
  const { value, setValue, isLoading } = useLocalStorage<unknown>(KEY);
  const cities = isLoading ? undefined : parseCities(value === undefined ? undefined : JSON.stringify(value));
  const change = useCallback(
    async (edit: (list: City[]) => City[]) => {
      // From storage, not from this screen: another window may have changed the list since.
      await setValue(edit(parseCities(await LocalStorage.getItem<string>(KEY))));
    },
    [setValue],
  );
  return { cities, change };
}

const dayIcon = (hour: number) =>
  isDay(hour)
    ? { source: Icon.Sun, tintColor: Color.PrimaryText }
    : { source: Icon.Moon, tintColor: Color.SecondaryText };

function AddCity({ onAdd }: { onAdd: (c: City) => Promise<void> }) {
  const { pop } = useNavigation();
  const [search, setSearch] = useState("");
  const now = useMinute();
  const [style] = useState(readStyle);
  return (
    <List
      navigationTitle="Add City"
      searchBarPlaceholder="Search cities and time zones"
      onSearchTextChange={setSearch}
      filtering={false}
    >
      {findPlaces(search).map((p) => {
        const c = clockTime(p.zone, HOME, now, style);
        return (
          <List.Item
            key={`${p.name} ${p.zone}`}
            title={p.name}
            subtitle={p.region}
            icon={dayIcon(c.hour)}
            accessories={[{ text: aheadText(c.ahead) }, { text: c.time }]}
            actions={
              <ActionPanel>
                <Action
                  title="Add City"
                  icon={Icon.Plus}
                  onAction={async () => {
                    await onAdd({ name: p.name, zone: p.zone });
                    pop();
                  }}
                />
              </ActionPanel>
            }
          />
        );
      })}
      <List.EmptyView icon={Icon.Globe} title="No city found" description="Try a larger city in the same time zone" />
    </List>
  );
}

export default function WorldClock() {
  const { cities, change } = useCities();
  const { push } = useNavigation();
  const now = useMinute();
  const [style] = useState(readStyle);

  const add = async (c: City) => {
    await change((list) => [...list.filter((x) => x.name !== c.name), c]);
    await showToast({ style: Toast.Style.Success, title: `Added ${c.name}` });
  };
  const addAction = (
    <Action
      title="Add City…"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      onAction={() => push(<AddCity onAdd={add} />)}
    />
  );

  const row = (name: string, zone: string, index?: number) => {
    const c = clockTime(zone, HOME, now, style);
    return (
      <List.Item
        key={name}
        id={index === undefined ? "home" : name}
        title={name}
        subtitle={index === undefined ? c.weekday : aheadText(c.ahead)}
        icon={dayIcon(c.hour)}
        accessories={[...(c.day ? [{ text: c.day }] : []), { text: { value: c.time, color: Color.PrimaryText } }]}
        actions={
          <ActionPanel>
            <Action.CopyToClipboard
              title="Copy Time"
              content={`${c.time}, ${c.weekday}${index === undefined ? "" : ` in ${name}`}`}
            />
            {addAction}
            {index !== undefined && cities && (
              <>
                {index > 0 && (
                  <Action
                    title="Move Higher"
                    icon={Icon.ArrowUp}
                    shortcut={Keyboard.Shortcut.Common.MoveUp}
                    onAction={() => change((list) => moved(list, index, -1))}
                  />
                )}
                {index < cities.length - 1 && (
                  <Action
                    title="Move Lower"
                    icon={Icon.ArrowDown}
                    shortcut={Keyboard.Shortcut.Common.MoveDown}
                    onAction={() => change((list) => moved(list, index, 1))}
                  />
                )}
                <Action
                  title="Remove City"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => change((list) => list.filter((x) => x.name !== name))}
                />
              </>
            )}
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List isLoading={!cities} searchBarPlaceholder="Search your cities">
      <List.Section title="Here">{row("This Mac", HOME)}</List.Section>
      <List.Section title="Elsewhere">
        {cities?.map((c, i) => row(c.name, c.zone, i))}
        {/* Always a row at the end, so adding is not hidden in the actions. A row and not an empty screen, whose actions
            Tinycast leaves out. */}
        {cities && (
          <List.Item
            id="add"
            title="Add City…"
            icon={{ source: Icon.Plus, tintColor: Color.SecondaryText }}
            actions={<ActionPanel>{addAction}</ActionPanel>}
          />
        )}
      </List.Section>
    </List>
  );
}
