import { Action, ActionPanel, Color, Detail, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { resultMarkdown } from "./components/RomanResultList";
import { fasti } from "./lib/fasti";
import { general, temporal } from "./lib/liturgy";
import { getRomanDateOptions, formatCivilDate } from "./lib/preferences";
import {
  astroToCivil,
  civilToAstro,
  ENGLISH_MONTHS,
  FRENCH_MONTHS,
  isoDate,
  monthLength,
  toRomanDate,
  today,
  type RomanDateResult,
} from "./lib/roman-calendar";

const missalUrl = (iso: string) => "https://www.missalemeum.com/en/calendar/" + iso;
async function request(url: string, language = "en") {
  const res = await fetch(url, { signal: AbortSignal.timeout(9000), headers: { "Accept-Language": language } });
  if (!res.ok) throw Error(String(res.status));
  return res;
}
async function loadDay(iso: string, old: boolean) {
  if (old) return "";
  const url =
    "https://litcal.johnromanodorazio.com/api/v5/calendar/" + iso.slice(0, 4) + "?year_type=CIVIL&return_type=JSON";
  const get = async (lang: string) => (await request(url, lang)).json() as Promise<Parameters<typeof general>[0]>;
  const [local, la] = await Promise.all([get("en"), get("la").catch(() => undefined)]);
  return general(local, iso, la);
}

function Liturgy({ r, old }: { r: RomanDateResult; old: boolean }) {
  const iso = isoDate(r.civil);
  const { data, isLoading, revalidate } = useCachedPromise(loadDay, [iso, old], {
    onError: () => undefined,
  });
  const { season, feast } = temporal(iso, old);
  // USCCB links use two-digit years. Avoid linking to a different century.
  const url = old
    ? missalUrl(iso)
    : r.civil.year >= 2000 && r.civil.year <= 2099
      ? "https://bible.usccb.org/bible/readings/" + iso.slice(5, 7) + iso.slice(8) + iso.slice(2, 4) + ".cfm"
      : undefined;
  const markdown = [
    "# " + formatCivilDate(r.civil, true, r.options.translationLanguage),
    old ? "1962 Missal" : "Current General Roman Calendar",
    "## " + season,
    feast,
    !old && (data || (isLoading ? "Loading…" : "Details unavailable. Only locally calculated dates are shown.")),
    old ? "Readings · Missale Meum" : "Source · Liturgical Calendar API. US readings may reflect local observances.",
    url && "[Read the texts](" + url + ")",
  ]
    .filter(Boolean)
    .join("\n\n");
  return (
    <Detail
      navigationTitle={old ? "1962 Missal" : "Roman Calendar"}
      isLoading={isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          {url && <Action.OpenInBrowser title="Read Texts" url={url} />}
          {!old && (
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              onAction={() => {
                void revalidate();
              }}
            />
          )}
        </ActionPanel>
      }
    />
  );
}

export default function Calendar() {
  const now = today();
  const current = now.year * 12 + now.month - 1;
  const [index, setIndex] = useState(current);
  const [selection, select] = useState<string>();
  const [query, setQuery] = useState("");
  const jump = query.trim().match(/^(\d{1,2})\/(-?\d{1,4})$/);
  const monthNumber = Number(jump?.[1]),
    yearNumber = Number(jump?.[2]);
  const pos =
    jump && monthNumber >= 1 && monthNumber <= 12 && yearNumber && yearNumber >= -753 && yearNumber <= 3000
      ? civilToAstro(yearNumber) * 12 + monthNumber - 1
      : index;
  const astro = Math.floor(pos / 12),
    year = astroToCivil(astro),
    month = pos - astro * 12 + 1;
  const options = getRomanDateOptions();
  const length = monthLength(astro, month, year < 1582);
  const results = Array.from({ length }, (_, i) => i + 1)
    .filter((day) => !(year === 1582 && month === 10 && day > 4 && day < 15))
    .map((day) => toRomanDate({ year, month, day }, options));
  const move = (next: number) => {
    select(undefined);
    setIndex(next);
    setQuery("");
  };
  const french = options.translationLanguage === "fr";
  const title =
    (french ? FRENCH_MONTHS : ENGLISH_MONTHS)[month - 1] +
    " " +
    (year < 0 ? -year + (french ? " av. J.-C." : " BCE") : year);
  const navigation = (
    <>
      {pos > -752 * 12 && (
        <Action
          title="Previous Month"
          shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }}
          onAction={() => move(pos - 1)}
        />
      )}
      {pos < 3000 * 12 + 11 && (
        <Action
          title="Next Month"
          shortcut={{ modifiers: ["cmd"], key: "arrowRight" }}
          onAction={() => move(pos + 1)}
        />
      )}
      <Action title="Today" shortcut={{ modifiers: ["cmd"], key: "t" }} onAction={() => move(current)} />
    </>
  );
  const selected = pos === current ? now.day : results[0].civil.day;
  return (
    <List
      isShowingDetail
      filtering={false}
      searchText={query}
      onSearchTextChange={(s) => {
        select(undefined);
        setQuery(s);
      }}
      onSelectionChange={(id) => select(id ?? undefined)}
      selectedItemId={selection ?? (query && !jump ? undefined : String(pos) + "/" + selected)}
      searchBarPlaceholder="Month/year (03/-44) or search this month"
    >
      <List.EmptyView
        title="No matching dates"
        description="Try another search or use Command and the arrow keys to change months."
        actions={<ActionPanel>{navigation}</ActionPanel>}
      />
      <List.Section title={title} subtitle="⌘ ←   ·   ⌘ →">
        {results.map((r) => {
          const { day } = r.civil;
          const antique = fasti(r.julian);
          const exact = r.n === 1;
          const marker = { kal: french ? "Calendes" : "Kalends", non: "Nones", id: "Ides" }[r.type];
          const event = year >= 1970 ? temporal(isoDate(r.civil), false).feast : "";
          const search = [day, r.abbreviated, r.latin, antique.event, event, exact && marker].join(" ");
          if (!jump && !search.toLowerCase().includes(query.trim().toLowerCase())) return null;
          const markdown = [
            "# " + formatCivilDate(r.civil, true, r.options.translationLanguage),
            resultMarkdown(r),
            "### Ancient Rome",
            antique.event,
            antique.status,
            antique.cycle,
            "Annual events are shown for reference. The A–H cycle assumes a common year and does not reconstruct market dates.",
            event && "### General Calendar",
            event,
          ]
            .filter(Boolean)
            .join("\n\n");
          return (
            <List.Item
              key={pos + "/" + day}
              id={pos + "/" + day}
              icon={
                exact
                  ? { source: "temple.png" }
                  : {
                      source: Icon.Calendar,
                      tintColor: pos === current && day === now.day ? Color.Green : Color.SecondaryText,
                    }
              }
              title={day + " · " + (exact ? marker : r.abbreviated)}
              detail={<List.Item.Detail markdown={markdown} />}
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard title="Copy Roman Date" content={r.abbreviated + " " + r.yearAbbreviated} />
                  <Action.CopyToClipboard title="Copy Full Latin Date" content={r.full.join(" ")} />
                  {navigation}
                  {year >= 1962 && <Action.Push title="1962 Missal" target={<Liturgy r={r} old />} />}
                  {year >= 1970 && (
                    <Action.Push title="Current Roman Calendar" target={<Liturgy r={r} old={false} />} />
                  )}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
