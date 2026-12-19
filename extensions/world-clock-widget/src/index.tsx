// City data and the time-travel idea come from "Time-Traveling World Clock" (MIT) by marky, iwex,
// ridemountainpig, 0xdhrv. The card design, primary city, Primary card and widget are this extension's own.
import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  getPreferenceValues,
  Grid,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { CityData, findFromCityStateProvince } from "city-timezones";
import { useEffect, useMemo, useState } from "react";
import {
  cityKey,
  dateFormatter,
  dayOfWeekFormatter,
  dayPart,
  flagFor,
  getIconForTime,
  layout,
  loadState,
  localTimeZone,
  makeTimeFormatter,
  offsetFromLocal,
  putOnCard,
  relativeDay,
  saveCities,
  savePrimary,
  shortDayFormatter,
  suggestCityFor,
  swapCard,
  takeOffCard,
  timeZoneLabel,
  wallClock,
  WIDGET_LIMIT,
  type SavedCity,
} from "./lib/clock";
import { clockCard, isDaytime, primaryCard, slimAddCard, slimCard } from "./lib/card";

type Prefs = { timeFormat?: "12h" | "24h"; showFlags?: boolean; showUtc?: boolean };

const MAX_TRAVEL = 12;

function useSecondTick() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);
}

/** A city's flag, or a day/night picture when flags are off or unknown. */
function cityIcon(c: CityData | undefined, wall: Date, showFlags: boolean) {
  const flag = c && showFlags ? flagFor(c) : "";
  return flag || getIconForTime(wall);
}

/** The time in plain text after a sun while the sun is up there, or a moon after dark, as on the cards. */
function timeAccessory(at: Date, wall: Date, place: CityData, formatted: string): List.Item.Accessory {
  const day = isDaytime(at, wall, place);
  return {
    icon: day ? { source: Icon.Sun, tintColor: Color.Yellow } : { source: Icon.Moon, tintColor: Color.Purple },
    text: { value: formatted, color: Color.PrimaryText },
    tooltip: `${day ? "Daytime" : "Night"} · ${shortDayFormatter.format(wall)}, ${dateFormatter.format(wall)}`,
  };
}

/** Long country names in the short form people use, so they fit on the small cards. */
const SHORT_COUNTRIES: Record<string, string> = {
  "United Kingdom": "UK",
  "United States of America": "USA",
  "United Arab Emirates": "UAE",
  "Democratic Republic of the Congo": "DR Congo",
  "Republic of the Congo": "Congo",
  "Bosnia and Herzegovina": "Bosnia",
};
const shortCountry = (country: string) => SHORT_COUNTRIES[country] ?? country;

type PickerSection = { title: string; subtitle?: string; cities: CityData[] };

/** Search every city in the database. With an empty search, shows `sections` instead. */
function CityPicker({
  navigationTitle,
  placeholder,
  actionTitle,
  sections,
  savedKeys,
  onPick,
  popOnPick,
}: {
  navigationTitle: string;
  placeholder: string;
  actionTitle: string;
  sections: PickerSection[];
  savedKeys: Set<string>;
  onPick: (c: CityData) => void;
  popOnPick?: boolean;
}) {
  const { pop } = useNavigation();
  const [query, setQuery] = useState("");
  const { timeFormat, showFlags } = getPreferenceValues<Prefs>();
  const timeFormatter = makeTimeFormatter(timeFormat);
  const now = new Date();
  const localWall = wallClock(now, localTimeZone());

  const results = useMemo(() => {
    if (!query.trim()) return [];
    return [...findFromCityStateProvince(query)].sort((a, b) => b.pop - a.pop).slice(0, 60);
  }, [query]);

  const row = (c: CityData, i: number) => {
    const wall = wallClock(now, c.timezone);
    const offset = offsetFromLocal(wall, localWall);
    return (
      <List.Item
        key={`${cityKey(c)}-${i}`}
        icon={cityIcon(c, wall, showFlags !== false)}
        title={c.city}
        subtitle={[c.province, c.country].filter((p) => p && p !== c.city).join(", ")}
        accessories={[
          ...(savedKeys.has(cityKey(c)) ? [{ icon: Icon.CheckCircle, tooltip: "Already in your cities" }] : []),
          { text: offset || "Same time" },
          timeAccessory(now, wall, c, timeFormatter.format(wall)),
        ]}
        actions={
          <ActionPanel>
            <Action
              icon={Icon.Check}
              title={actionTitle}
              onAction={() => {
                onPick(c);
                if (popOnPick) pop();
              }}
            />
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      navigationTitle={navigationTitle}
      searchBarPlaceholder={placeholder}
      filtering={false}
      searchText={query}
      onSearchTextChange={setQuery}
    >
      <List.EmptyView icon={Icon.MagnifyingGlass} title="No city found" description="Try another spelling" />
      {query.trim() ? (
        <List.Section title="Results">{results.map(row)}</List.Section>
      ) : (
        sections
          .filter((s) => s.cities.length)
          .map((s) => (
            <List.Section key={s.title} title={s.title} subtitle={s.subtitle}>
              {s.cities.map(row)}
            </List.Section>
          ))
      )}
    </List>
  );
}

/**
 * The Primary card's editor: your city at the top, the two cities beside it under that, and every
 * other saved city below, each a row whose Enter does the obvious thing.
 */
function EditCardView() {
  const [cities, setCities] = useState<SavedCity[]>([]);
  const [primaryKey, setPrimaryKey] = useState<string | undefined>();
  const [isLoading, setIsLoading] = useState(true);
  const { timeFormat, showFlags } = getPreferenceValues<Prefs>();
  const timeFormatter = makeTimeFormatter(timeFormat);
  const now = new Date();
  const tz = localTimeZone();
  const localWall = wallClock(now, tz);

  useEffect(() => {
    loadState().then((s) => {
      setCities(s.cities);
      setPrimaryKey(s.primaryKey);
      setIsLoading(false);
    });
  }, []);

  const update = (next: SavedCity[]) => {
    setCities(next);
    saveCities(next);
  };
  const savedKeys = new Set(cities.map(cityKey));
  const primary = cities.find((c) => cityKey(c) === primaryKey);
  const onCard = layout(cities, primaryKey, tz).favorites;
  const others = cities.filter((c) => c !== primary && !onCard.includes(c));
  const full = onCard.length >= WIDGET_LIMIT;

  const addToCard = (city: SavedCity, list = cities) => {
    const { next, bumped } = putOnCard(list, primaryKey, city);
    update(next);
    showToast({
      style: Toast.Style.Success,
      title: `${city.city} is on your Primary card`,
      message: bumped ? `${bumped.city} moved to Others` : undefined,
    });
  };

  const choosePrimary = (c: CityData) => {
    const key = cityKey(c);
    if (!savedKeys.has(key)) update([...cities, { ...c, inWidget: false }]);
    setPrimaryKey(key);
    savePrimary(key);
    showToast({ style: Toast.Style.Success, title: `${c.city} is your primary city` });
  };

  const addNewCity = (c: CityData) => {
    if (savedKeys.has(cityKey(c))) {
      const saved = cities.find((s) => cityKey(s) === cityKey(c));
      if (saved && saved !== primary) addToCard(saved);
      return;
    }
    const added: SavedCity = { ...c, inWidget: false };
    addToCard(added, [...cities, added]);
  };

  const describeRow = (c: CityData) => {
    const wall = wallClock(now, c.timezone);
    const day = isDaytime(now, wall, c);
    return {
      icon: cityIcon(c, wall, showFlags !== false),
      accessories: [
        { text: offsetFromLocal(wall, localWall) || "Same time" },
        {
          icon: day ? { source: Icon.Sun, tintColor: Color.Yellow } : { source: Icon.Moon, tintColor: Color.Purple },
          text: { value: timeFormatter.format(wall), color: Color.PrimaryText },
        },
      ] as List.Item.Accessory[],
    };
  };

  const addCityAction = (
    <Action.Push
      icon={Icon.PlusCircle}
      title="Add a New City to the Card"
      shortcut={Keyboard.Shortcut.Common.New}
      target={
        <CityPicker
          navigationTitle="Add a City to the Primary Card"
          placeholder="Search for a city…"
          actionTitle="Add to Primary Card"
          sections={[]}
          savedKeys={savedKeys}
          onPick={addNewCity}
          popOnPick
        />
      }
    />
  );

  return (
    <List isLoading={isLoading} navigationTitle="Edit Primary Card" searchBarPlaceholder="Filter cities…">
      <List.Section title="Your City">
        {primary ? (
          <List.Item
            key="primary"
            title={primary.city}
            subtitle={primary.country}
            {...describeRow(primary)}
            actions={
              <ActionPanel>
                <Action.Push
                  icon={Icon.House}
                  title="Change Primary City"
                  target={
                    <CityPicker
                      navigationTitle="Change Primary City"
                      placeholder="Search for your city…"
                      actionTitle="Set as My Primary City"
                      sections={[{ title: "Your Cities", cities }]}
                      savedKeys={savedKeys}
                      onPick={choosePrimary}
                      popOnPick
                    />
                  }
                />
              </ActionPanel>
            }
          />
        ) : null}
      </List.Section>
      <List.Section title="Beside It" subtitle={`${onCard.length} of ${WIDGET_LIMIT}`}>
        {onCard.map((c, i) => (
          <List.Item
            key={cityKey(c)}
            title={c.city}
            subtitle={c.country}
            keywords={[c.country]}
            {...describeRow(c)}
            actions={
              <ActionPanel>
                <Action
                  icon={Icon.MinusCircle}
                  title="Remove from Card"
                  onAction={() => {
                    update(takeOffCard(cities, c));
                    showToast({ style: Toast.Style.Success, title: `${c.city} moved to Others` });
                  }}
                />
                {onCard.length > 1 ? (
                  <Action
                    icon={i === 0 ? Icon.ArrowDown : Icon.ArrowUp}
                    title={i === 0 ? "Move Lower" : "Move Higher"}
                    shortcut={i === 0 ? Keyboard.Shortcut.Common.MoveDown : Keyboard.Shortcut.Common.MoveUp}
                    onAction={() => update(swapCard(cities, primaryKey))}
                  />
                ) : null}
                <Action icon={Icon.House} title="Make Primary City" onAction={() => choosePrimary(c)} />
                {addCityAction}
              </ActionPanel>
            }
          />
        ))}
        {Array.from({ length: WIDGET_LIMIT - onCard.length }, (_, i) => (
          <List.Item
            key={`empty-${i}`}
            icon={Icon.PlusCircle}
            title="Empty place"
            subtitle={others.length ? "Pick a city below, or add a new one" : "Add a city to show it here"}
            actions={<ActionPanel>{addCityAction}</ActionPanel>}
          />
        ))}
      </List.Section>
      <List.Section title="Your Other Cities">
        {others.map((c) => (
          <List.Item
            key={cityKey(c)}
            title={c.city}
            subtitle={c.country}
            keywords={[c.country]}
            {...describeRow(c)}
            actions={
              <ActionPanel>
                <Action
                  icon={Icon.PlusCircle}
                  title={full ? `Add to Card Instead of ${onCard[WIDGET_LIMIT - 1].city}` : "Add to Card"}
                  onAction={() => addToCard(c)}
                />
                <Action icon={Icon.House} title="Make Primary City" onAction={() => choosePrimary(c)} />
                {addCityAction}
                <Action
                  icon={Icon.Trash}
                  title="Remove City"
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => update(cities.filter((x) => x !== c))}
                />
              </ActionPanel>
            }
          />
        ))}
        <List.Item
          key="add"
          icon={Icon.PlusCircle}
          title="Add a New City…"
          subtitle="Search any city in the world"
          actions={<ActionPanel>{addCityAction}</ActionPanel>}
        />
      </List.Section>
    </List>
  );
}

export default function Command() {
  const [cities, setCities] = useState<SavedCity[]>([]);
  const [primaryKey, setPrimaryKey] = useState<string | undefined>();
  const [isLoading, setIsLoading] = useState(true);
  const [offsetHrs, setOffsetHrs] = useState(0);
  const prefs = getPreferenceValues<Prefs>();
  const showFlags = prefs.showFlags !== false;
  const timeFormatter = makeTimeFormatter(prefs.timeFormat);
  useSecondTick();

  const reload = () =>
    loadState().then((s) => {
      setCities(s.cities);
      setPrimaryKey(s.primaryKey);
      setIsLoading(false);
    });

  useEffect(() => {
    reload();
  }, []);

  const tz = localTimeZone();
  const here = suggestCityFor(tz);
  const savedKeys = new Set(cities.map(cityKey));

  const update = (next: SavedCity[]) => {
    setCities(next);
    saveCities(next);
  };

  /** Makes `c` the primary city, adding it to the list first if needed. */
  const choosePrimary = (c: CityData) => {
    const key = cityKey(c);
    if (!cities.some((s) => cityKey(s) === key)) update([...cities, { ...c, inWidget: false }]);
    setPrimaryKey(key);
    savePrimary(key);
    showToast({ style: Toast.Style.Success, title: `${c.city} is your primary city` });
  };

  // Onboarding: nothing else makes sense until the user says where home is.
  if (!isLoading && !primaryKey) {
    return (
      <CityPicker
        navigationTitle="Welcome: Choose Your Primary City"
        placeholder="Where do you live? Search for your city…"
        actionTitle="Set as My Primary City"
        sections={[
          { title: "Suggested", subtitle: "From your Mac's time zone", cities: here ? [here] : [] },
          { title: "Your Cities", cities: cities.filter((c) => !here || cityKey(c) !== cityKey(here)) },
        ]}
        savedKeys={savedKeys}
        onPick={choosePrimary}
      />
    );
  }

  const { local: localCity, primary: awayPrimary, favorites } = layout(cities, primaryKey, tz);
  // Every saved city that isn't on the Primary card or shown as where you are now.
  const otherCities = cities.filter(
    (c) => c !== localCity && c !== awayPrimary && cityKey(c) !== primaryKey && !favorites.includes(c),
  );

  const add = (c: CityData) => {
    if (savedKeys.has(cityKey(c))) {
      showToast({ style: Toast.Style.Failure, title: `${c.city} is already in your cities` });
      return;
    }
    // New cities go on the Primary card while it has room for them.
    const onCard = favorites.length < WIDGET_LIMIT;
    const added: SavedCity = { ...c, inWidget: false };
    update(onCard ? putOnCard([...cities, added], primaryKey, added).next : [...cities, added]);
    showToast({
      style: Toast.Style.Success,
      title: `Added ${c.city}`,
      message: onCard ? "It's on your Primary card" : "It's in Others",
    });
  };

  /** Swaps a city with its neighbour in the same group, which sets the widget's order. */
  const move = (city: SavedCity, group: SavedCity[], by: -1 | 1) => {
    const neighbour = group[group.indexOf(city) + by];
    if (!neighbour) return;
    const next = [...cities];
    const a = next.indexOf(city);
    const b = next.indexOf(neighbour);
    [next[a], next[b]] = [next[b], next[a]];
    update(next);
  };

  const addToCard = (city: SavedCity) => {
    const { next, bumped } = putOnCard(cities, primaryKey, city);
    update(next);
    showToast({
      style: Toast.Style.Success,
      title: `${city.city} is on your Primary card`,
      message: bumped ? `${bumped.city} moved to Others` : undefined,
    });
  };

  const editCardAction = (
    <Action.Push
      icon={Icon.Pencil}
      title="Edit Primary Card"
      shortcut={Keyboard.Shortcut.Common.Edit}
      target={<EditCardView />}
      onPop={reload}
    />
  );

  const travel = (hours: number) => setOffsetHrs(Math.max(-MAX_TRAVEL, Math.min(MAX_TRAVEL, hours)));

  const at = new Date(Date.now() + offsetHrs * 3_600_000);
  const localWall = wallClock(at, tz);

  const addCityAction = (
    <Action.Push
      icon={Icon.PlusCircle}
      title="Add City"
      shortcut={Keyboard.Shortcut.Common.New}
      target={
        <CityPicker
          navigationTitle="Add City"
          placeholder="Search for a city…"
          actionTitle="Add City"
          sections={here && !savedKeys.has(cityKey(here)) ? [{ title: "You're Here", cities: [here] }] : []}
          savedKeys={savedKeys}
          onPick={add}
          popOnPick
        />
      }
    />
  );

  const changePrimaryAction = (
    <Action.Push
      icon={Icon.House}
      title="Change Primary City"
      shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
      target={
        <CityPicker
          navigationTitle="Change Primary City"
          placeholder="Search for your city…"
          actionTitle="Set as My Primary City"
          sections={[{ title: "Your Cities", cities }]}
          savedKeys={savedKeys}
          onPick={choosePrimary}
          popOnPick
        />
      }
    />
  );

  const actions = (copyText: string, city?: SavedCity, group?: SavedCity[]) => {
    const isPrimary = !!city && cityKey(city) === primaryKey;
    return (
      <ActionPanel>
        <ActionPanel.Section>
          <Action.CopyToClipboard title="Copy Time" content={copyText} />
          <Action
            icon={Icon.CopyClipboard}
            title="Copy Time and Keep Open"
            onAction={async () => {
              await Clipboard.copy(copyText);
              showToast({ style: Toast.Style.Success, title: "Copied", message: copyText });
            }}
          />
        </ActionPanel.Section>
        <ActionPanel.Section title="Time Travel">
          <Action
            icon={Icon.ArrowRight}
            title="Add 1 Hour"
            shortcut={{ modifiers: ["cmd"], key: "arrowRight" }}
            onAction={() => travel(offsetHrs + 1)}
          />
          <Action
            icon={Icon.ArrowLeft}
            title="Subtract 1 Hour"
            shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }}
            onAction={() => travel(offsetHrs - 1)}
          />
          {offsetHrs ? (
            <Action
              icon={Icon.Clock}
              title="Back to Now"
              shortcut={{ modifiers: ["cmd"], key: "0" }}
              onAction={() => travel(0)}
            />
          ) : null}
        </ActionPanel.Section>
        <ActionPanel.Section title="Cities">
          {editCardAction}
          {city && !isPrimary && !favorites.includes(city) ? (
            <Action
              icon={Icon.Pin}
              title="Add to Primary Card"
              shortcut={Keyboard.Shortcut.Common.Pin}
              onAction={() => addToCard(city)}
            />
          ) : null}
          {addCityAction}
          {city && group && group.length > 1 ? (
            <>
              <Action
                icon={Icon.ArrowUp}
                title="Move Higher"
                shortcut={Keyboard.Shortcut.Common.MoveUp}
                onAction={() => move(city, group, -1)}
              />
              <Action
                icon={Icon.ArrowDown}
                title="Move Lower"
                shortcut={Keyboard.Shortcut.Common.MoveDown}
                onAction={() => move(city, group, 1)}
              />
            </>
          ) : null}
          {city && !isPrimary ? (
            <Action
              icon={Icon.House}
              title="Set as Primary City"
              shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
              onAction={() => choosePrimary(city)}
            />
          ) : (
            changePrimaryAction
          )}
          {city && !isPrimary ? (
            <Action
              icon={Icon.Trash}
              title="Remove City"
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={() => update(cities.filter((c) => c !== city))}
            />
          ) : null}
        </ActionPanel.Section>
      </ActionPanel>
    );
  };

  const describe = (name: string, wall: Date) =>
    `${name}: ${timeFormatter.format(wall)}, ${shortDayFormatter.format(wall)} ${dateFormatter.format(wall)}`;
  const card = (name: string, wall: Date, place: CityData | undefined, badge: string | undefined, bottom: string) =>
    clockCard({
      city: name,
      iso2: showFlags ? place?.iso2 : undefined,
      time: timeFormatter.format(wall),
      badge,
      bottom,
      day: isDaytime(at, wall, place),
    });

  const primaryCity = cities.find((c) => cityKey(c) === primaryKey);
  const atHome = !!primaryCity && primaryCity.timezone === tz;
  // Away from home: a saved city in the local time zone, else a suggestion such as Budapest.
  const awayLocal = !atHome && localCity && localCity !== primaryCity ? localCity : undefined;
  const suggestion = !atHome && !cities.some((c) => c.timezone === tz) ? here : undefined;
  const travelLabel = offsetHrs ? `${offsetHrs > 0 ? "+" : "−"}${Math.abs(offsetHrs)}h` : "";
  const utcWall = wallClock(at, "UTC");
  const dateLine = (wall: Date) => `${dayOfWeekFormatter.format(wall)} · ${dateFormatter.format(wall)}`;

  const primaryItem = (() => {
    if (!primaryCity) return null;
    const wall = wallClock(at, primaryCity.timezone);
    const offset = offsetFromLocal(wall, localWall) || "Same time";
    return (
      <Grid.Item
        key="primary"
        content={{
          // NY large on the left; the top two favorites, as in the widget, stacked on the right.
          value: primaryCard(
            {
              city: primaryCity.city,
              iso2: showFlags ? primaryCity.iso2 : undefined,
              time: timeFormatter.format(wall),
              badge: atHome ? "LOCAL · PRIMARY" : "PRIMARY",
              bottom: atHome ? dateLine(wall) : `${relativeDay(wall, localWall)} · ${offset}`,
              day: isDaytime(at, wall, primaryCity),
            },
            favorites.map((c) => {
              const fWall = wallClock(at, c.timezone);
              return {
                city: c.city.split("-")[0].trim(),
                iso2: showFlags ? c.iso2 : undefined,
                time: timeFormatter.format(fWall),
                note: `${relativeDay(fWall, localWall)} · ${offsetFromLocal(fWall, localWall) || "Same time"}`,
                day: isDaytime(at, fWall, c),
              };
            }),
          ),
          tooltip: `Your primary city · ${dayPart(wall).label}`,
        }}
        keywords={[primaryCity.city, primaryCity.country, "primary", "home"]}
        actions={actions(describe(primaryCity.city, wall), primaryCity)}
      />
    );
  })();

  const localItem = (() => {
    if (atHome) return null;
    const place = awayLocal ?? suggestion;
    const name = place?.city ?? timeZoneLabel(tz);
    const content = {
      value: card(name, localWall, place, suggestion ? "SUGGESTED" : "LOCAL", dateLine(localWall)),
      tooltip: suggestion ? `You're in ${name}'s time zone` : `Your local time · ${dayPart(localWall).label}`,
    };
    const suggestionActions = suggestion ? (
      <ActionPanel>
        <ActionPanel.Section>
          <Action icon={Icon.PlusCircle} title={`Add ${suggestion.city}`} onAction={() => add(suggestion)} />
          <Action.CopyToClipboard title="Copy Time" content={describe(name, localWall)} />
        </ActionPanel.Section>
        <ActionPanel.Section>{addCityAction}</ActionPanel.Section>
      </ActionPanel>
    ) : undefined;
    return (
      <Grid.Item
        key="local"
        content={content}
        keywords={[name, "local", "here"]}
        actions={suggestionActions ?? actions(describe(name, localWall), awayLocal)}
      />
    );
  })();

  return (
    <Grid
      isLoading={isLoading}
      columns={3}
      aspectRatio="3/2"
      fit={Grid.Fit.Fill}
      inset={Grid.Inset.Zero}
      navigationTitle={travelLabel ? `World Clock (${travelLabel})` : "World Clock"}
      searchBarPlaceholder="Filter your cities…"
      searchBarAccessory={
        <Grid.Dropdown tooltip="Time travel" value={String(offsetHrs)} onChange={(v) => travel(Number(v))}>
          <Grid.Dropdown.Item title="Now" value="0" icon={Icon.Clock} />
          <Grid.Dropdown.Section title="Later">
            {Array.from({ length: MAX_TRAVEL }, (_, i) => (
              <Grid.Dropdown.Item key={i} title={`+${i + 1}h`} value={String(i + 1)} />
            ))}
          </Grid.Dropdown.Section>
          <Grid.Dropdown.Section title="Earlier">
            {Array.from({ length: MAX_TRAVEL }, (_, i) => (
              <Grid.Dropdown.Item key={i} title={`−${i + 1}h`} value={String(-(i + 1))} />
            ))}
          </Grid.Dropdown.Section>
        </Grid.Dropdown>
      }
    >
      <Grid.Section title={travelLabel ? `Primary, ${travelLabel}` : "Primary"} columns={2} aspectRatio="16/9">
        {primaryItem}
      </Grid.Section>
      {localItem ? (
        <Grid.Section
          title={suggestion ? "Suggested" : "You're Here"}
          subtitle={suggestion ? "Your Mac is in this time zone" : "Local time"}
        >
          {localItem}
        </Grid.Section>
      ) : null}
      <Grid.Section
        title="Others"
        subtitle={
          otherCities.length ? "Not on your Primary card" : "Cities you add beyond the Primary card appear here"
        }
        columns={4}
        aspectRatio="16/9"
      >
        {prefs.showUtc ? (
          <Grid.Item
            key="utc"
            content={slimCard({
              city: "UTC",
              detail: "Universal time",
              time: timeFormatter.format(utcWall),
              offset: offsetFromLocal(utcWall, localWall) || "Same time",
              day: isDaytime(at, utcWall),
            })}
            keywords={["UTC", "GMT"]}
            actions={actions(describe("UTC", utcWall))}
          />
        ) : null}
        {otherCities.map((c) => {
          const wall = wallClock(at, c.timezone);
          const rel = relativeDay(wall, localWall);
          return (
            <Grid.Item
              key={cityKey(c)}
              content={{
                value: slimCard({
                  city: c.city,
                  iso2: showFlags ? c.iso2 : undefined,
                  detail: shortCountry(c.country),
                  time: timeFormatter.format(wall),
                  dayTag: rel === "Today" ? undefined : rel,
                  offset: offsetFromLocal(wall, localWall) || "Same time",
                  day: isDaytime(at, wall, c),
                }),
                tooltip: `${c.city}, ${c.country} · ${dayPart(wall).label}`,
              }}
              keywords={[c.city, c.country, c.province ?? ""].filter(Boolean)}
              actions={actions(describe(c.city, wall), c, otherCities)}
            />
          );
        })}
        <Grid.Item
          key="add"
          content={{ value: slimAddCard("Add City"), tooltip: "Search any city in the world" }}
          keywords={["add", "new"]}
          actions={<ActionPanel>{addCityAction}</ActionPanel>}
        />
      </Grid.Section>
    </Grid>
  );
}
