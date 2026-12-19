import { Action, ActionPanel, Clipboard, getPreferenceValues, Icon, Widget } from "@raycast/api";
import type { CityData } from "city-timezones";
import {
  cityKey,
  dateFormatter,
  layout,
  localTimeZone,
  makeTimeFormatter,
  suggestCityFor,
  timeZoneLabel,
  wallClock,
  type TimeFormat,
} from "../lib/clock";
import { isDaytime } from "../lib/card";
import { openWorldClock, useMinuteTick, useSavedState } from "../lib/widget";

/** Codes people already know, from airports and city abbreviations. */
const KNOWN_CODES: Record<string, string> = {
  "New York": "NYC",
  London: "LON",
  "Tel Aviv": "TLV",
  Jerusalem: "JLM",
  Paris: "PAR",
  Tokyo: "TYO",
  "Los Angeles": "LA",
  "San Francisco": "SF",
  Chicago: "CHI",
  Berlin: "BER",
  Amsterdam: "AMS",
  Singapore: "SIN",
  "Hong Kong": "HKG",
  Sydney: "SYD",
  Dubai: "DXB",
  Toronto: "YYZ",
  Madrid: "MAD",
  Rome: "ROM",
  Bangkok: "BKK",
  Seoul: "SEL",
  Shanghai: "SHA",
  Beijing: "BJS",
  Mumbai: "BOM",
  Moscow: "MOW",
  Istanbul: "IST",
  "Mexico City": "MEX",
  "São Paulo": "SAO",
  "Buenos Aires": "BUE",
  Miami: "MIA",
  Boston: "BOS",
  Seattle: "SEA",
  Denver: "DEN",
  Austin: "AUS",
  Zurich: "ZRH",
  Budapest: "BUD",
  Lisbon: "LIS",
  Athens: "ATH",
  Vienna: "VIE",
  Prague: "PRG",
  Warsaw: "WAW",
};

/** "Tel Aviv-Yafo" → "Tel Aviv". */
const shortName = (name: string) => name.split("-")[0].trim();

/** A three-letter code for the small row: "London" → "LON", "Tel Aviv-Yafo" → "TLV". */
const cityCode = (name: string) => {
  const base = shortName(name);
  const words = base.split(/\s+/).filter(Boolean);
  const fallback = words.length > 1 ? words.map((w) => w[0]).join("") : base.slice(0, 3);
  return (KNOWN_CODES[base] ?? fallback).slice(0, 3).toUpperCase();
};

/** The primary city on the large line: short names whole ("London"), longer ones as initials ("NY"). */
const heroName = (name: string) => {
  const base = shortName(name);
  if (base.length <= 7) return base;
  const words = base.split(/\s+/);
  return words.length > 1
    ? words
        .map((w) => w[0])
        .join("")
        .toUpperCase()
    : cityCode(base);
};

type Clock = { id: string; name: string; wall: Date; day: boolean };

/**
 * Your primary city in large type, and under it, smaller, up to two more clocks: where you are now
 * when that isn't your primary city, then the two cities on your Primary card. No city is shown twice.
 */
export default function WorldClockWidget() {
  const { timeFormat } = getPreferenceValues<{ timeFormat?: TimeFormat }>();
  const now = useMinuteTick();
  const state = useSavedState();
  const timeFormatter = makeTimeFormatter(timeFormat);
  const tz = localTimeZone();

  const clock = (id: string, name: string, timeZone: string, place?: CityData): Clock => {
    const wall = wallClock(now, timeZone);
    return { id, name, wall, day: isDaytime(now, wall, place) };
  };

  const primaryCity = state?.cities.find((c) => cityKey(c) === state.primaryKey);
  const primary = primaryCity
    ? clock(cityKey(primaryCity), primaryCity.city, primaryCity.timezone, primaryCity)
    : undefined;
  const others: Clock[] = [];
  if (state && primaryCity) {
    const { local, favorites } = layout(state.cities, state.primaryKey, tz);
    if (primaryCity.timezone !== tz) {
      const here = local ?? suggestCityFor(tz);
      others.push(clock("local", here?.city ?? timeZoneLabel(tz), tz, here));
    }
    others.push(...favorites.map((c) => clock(cityKey(c), c.city, c.timezone, c)));
  }
  const row = others
    .slice(0, 2)
    .map((c) => `${cityCode(c.name)} ${timeFormatter.format(c.wall)}`)
    .join(" · ");
  const all = primary ? [primary, ...others] : others;

  return (
    <Widget.Stats
      isLoading={state === undefined}
      actions={
        <ActionPanel>
          <Action icon={Icon.Globe} title="Open World Clock" onAction={openWorldClock} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="No primary city" subtitle="Open World Clock to choose one" />
      {primary ? (
        <Widget.Stats.Item
          id={primary.id}
          value={`${heroName(primary.name)} ${timeFormatter.format(primary.wall)}`}
          title={row || `${primary.name} · ${dateFormatter.format(primary.wall)}`}
          tooltip={all.map((c) => `${c.name}: ${timeFormatter.format(c.wall)} (${c.day ? "day" : "night"})`).join("\n")}
          actions={
            <ActionPanel>
              <Action icon={Icon.Globe} title="Open World Clock" onAction={openWorldClock} />
              <Action
                icon={Icon.CopyClipboard}
                title="Copy Times"
                onAction={() => Clipboard.copy(all.map((c) => `${c.name}: ${timeFormatter.format(c.wall)}`).join("\n"))}
              />
            </ActionPanel>
          }
        />
      ) : null}
    </Widget.Stats>
  );
}
