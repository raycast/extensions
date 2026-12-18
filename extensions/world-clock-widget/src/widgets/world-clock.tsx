import {
  Action,
  ActionPanel,
  Clipboard,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  Widget,
} from "@raycast/api";
import type { CityData } from "city-timezones";
import { useEffect, useState } from "react";
import {
  cityKey,
  compactTime,
  dateFormatter,
  findLocalCity,
  flagFor,
  getIconForTime,
  loadCities,
  localTimeZone,
  makeTimeFormatter,
  offsetFromLocal,
  relativeDay,
  timeZoneLabel,
  wallClock,
  type TimeFormat,
} from "../lib/clock";

type Style = "stats" | "tiles" | "dial";
type Prefs = { timeFormat?: TimeFormat; showFlags?: boolean; showLocal?: boolean; style?: Style };

type Entry = {
  id: string;
  name: string;
  flag: string;
  timeZone: string;
  wall: Date;
  isLocal: boolean;
};

const openWorldClock = () => launchCommand({ name: "index", type: LaunchType.UserInitiated });

/** Re-render at the top of every minute, so the times tick over with the system clock. */
function useMinuteTick() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    const timeout = setTimeout(
      () => {
        setNow(new Date());
        interval = setInterval(() => setNow(new Date()), 60_000);
      },
      60_000 - (Date.now() % 60_000) + 50,
    );
    return () => {
      clearTimeout(timeout);
      if (interval) clearInterval(interval);
    };
  }, []);
  return now;
}

/**
 * Local time first, then the saved cities. A city that shows the same time as local time
 * becomes the local entry instead of being listed twice, wherever the Mac happens to be.
 */
function buildEntries(cities: CityData[], now: Date, prefs: Prefs): Entry[] {
  const showFlags = prefs.showFlags !== false;
  const toEntry = (c: CityData, isLocal: boolean): Entry => ({
    id: cityKey(c),
    name: c.city,
    flag: showFlags ? flagFor(c) : "",
    timeZone: c.timezone,
    wall: wallClock(now, c.timezone),
    isLocal,
  });

  if (prefs.showLocal === false) return cities.map((c) => toEntry(c, false));

  const localCity = findLocalCity(cities, now);
  const tz = localTimeZone();
  const local: Entry = localCity
    ? toEntry(localCity, true)
    : { id: "local", name: timeZoneLabel(tz), flag: "", timeZone: tz, wall: wallClock(now, tz), isLocal: true };
  return [local, ...cities.filter((c) => c !== localCity).map((c) => toEntry(c, false))].slice(0, 12);
}

export default function WorldClockWidget() {
  const prefs = getPreferenceValues<Prefs>();
  const now = useMinuteTick();
  const [cities, setCities] = useState<CityData[] | undefined>();

  useEffect(() => {
    loadCities().then(setCities);
  }, []);

  const timeFormatter = makeTimeFormatter(prefs.timeFormat);
  const localWall = wallClock(now, localTimeZone());
  const entries = cities ? buildEntries(cities, now, prefs) : [];

  const label = (e: Entry) => (e.flag ? `${e.flag} ${e.name}` : e.name);
  const when = (e: Entry) => {
    if (e.isLocal) return "Local";
    const day = relativeDay(e.wall, localWall);
    const offset = offsetFromLocal(e.wall, localWall);
    return offset ? `${day} · ${offset}` : day;
  };
  const tooltip = (e: Entry) => `${when(e)} · ${dateFormatter.format(e.wall)} · ${e.timeZone}`;

  const itemActions = (e: Entry) => (
    <ActionPanel>
      <Action icon={Icon.Globe} title="Open World Clock" onAction={openWorldClock} />
      <Action
        icon={Icon.CopyClipboard}
        title="Copy Time"
        onAction={() => Clipboard.copy(`${e.name}: ${timeFormatter.format(e.wall)}, ${dateFormatter.format(e.wall)}`)}
      />
    </ActionPanel>
  );

  const widgetActions = (
    <ActionPanel>
      <Action icon={Icon.Globe} title="Open World Clock" onAction={openWorldClock} />
    </ActionPanel>
  );
  const isLoading = cities === undefined;
  const empty = <Widget.EmptyState title="No cities yet" subtitle="Open World Clock to add cities" />;

  if (prefs.style === "tiles") {
    return (
      <Widget.List isLoading={isLoading} layout={Widget.List.Layout.Tiles} actions={widgetActions}>
        {empty}
        {entries.map((e) => (
          <Widget.List.Item
            key={e.id}
            id={e.id}
            icon={{ value: getIconForTime(e.wall), tooltip: tooltip(e) }}
            title={timeFormatter.format(e.wall)}
            subtitle={label(e)}
            accessories={[{ text: when(e) }]}
            actions={itemActions(e)}
          />
        ))}
      </Widget.List>
    );
  }

  if (prefs.style === "dial") {
    return (
      <Widget.Gauges isLoading={isLoading} variant={Widget.Gauges.Variant.Dial} actions={widgetActions}>
        {empty}
        {entries.map((e) => (
          <Widget.Gauges.Item
            key={e.id}
            id={e.id}
            title={label(e)}
            value={compactTime(e.wall, prefs.timeFormat)}
            subtitle={when(e)}
            fraction={(e.wall.getHours() * 60 + e.wall.getMinutes()) / 1440}
            tooltip={tooltip(e)}
            actions={itemActions(e)}
          />
        ))}
      </Widget.Gauges>
    );
  }

  // Default: Big Times.
  return (
    <Widget.Stats isLoading={isLoading} actions={widgetActions}>
      {empty}
      {entries.map((e) => (
        <Widget.Stats.Item
          key={e.id}
          id={e.id}
          value={timeFormatter.format(e.wall)}
          title={e.isLocal ? `${label(e)} · Local` : `${label(e)} · ${when(e)}`}
          tooltip={tooltip(e)}
          actions={itemActions(e)}
        />
      ))}
    </Widget.Stats>
  );
}
