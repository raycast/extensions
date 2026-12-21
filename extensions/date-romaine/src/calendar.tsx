import { Action, ActionPanel, Color, Detail, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { resultMarkdown } from "./components/RomanResultList";
import { fasti } from "./lib/fasti";
import { general, missal, temporal } from "./lib/liturgy";
import { getRomanDateOptions, t, formatCivilDate } from "./lib/preferences";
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
async function loadDay(iso: string, old: boolean, language: "fr" | "en") {
  if (old) return missal(await (await request(missalUrl(iso))).text(), language);
  const url =
    "https://litcal.johnromanodorazio.com/api/v5/calendar/" + iso.slice(0, 4) + "?year_type=CIVIL&return_type=JSON";
  const get = async (lang: string) => (await request(url, lang)).json() as Promise<Parameters<typeof general>[0]>;
  const [local, la] = await Promise.all([get(language), get("la").catch(() => undefined)]);
  return general(local, iso, la);
}

function Liturgy({ r, old }: { r: RomanDateResult; old: boolean }) {
  const iso = isoDate(r.civil);
  const { data, isLoading, revalidate } = useCachedPromise(loadDay, [iso, old, r.options.language ?? "en"], {
    onError: () => undefined,
  });
  const { season, feast } = temporal(iso, old, r.options.language);
  const url = old ? missalUrl(iso) : "https://www.aelf.org/" + iso + "/romain/messe";
  const markdown = [
    "# " + formatCivilDate(r.civil, true),
    old ? t("1962 Missal", "Missel de 1962") : t("Current General Roman Calendar", "Calendrier romain général actuel"),
    "## " + season,
    feast,
    data ||
      (isLoading
        ? t("Loading…", "Consultation en cours…")
        : t(
            "Details unavailable. Only locally calculated dates are shown.",
            "Fiche indisponible. Seuls les repères locaux sont affichés.",
          )),
    old
      ? t("Source · Missale Meum", "Source en anglais · Missale Meum")
      : t(
          "Source · Liturgical Calendar API. French readings may reflect local transfers.",
          "Source · Liturgical Calendar API. Les lectures françaises peuvent suivre des transferts locaux.",
        ),
    t("[Read the texts](", "[Consulter les textes](") + url + ")",
  ]
    .filter(Boolean)
    .join("\n\n");
  return (
    <Detail
      navigationTitle={old ? t("1962 Missal", "Missel de 1962") : t("Roman Calendar", "Calendrier romain")}
      isLoading={isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title={t("Read Texts", "Lire les textes")} url={url} />
          <Action
            title={t("Refresh", "Actualiser")}
            icon={Icon.ArrowClockwise}
            onAction={() => {
              void revalidate();
            }}
          />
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
  const title =
    (options.language === "en" ? ENGLISH_MONTHS : FRENCH_MONTHS)[month - 1] +
    " " +
    (year < 0 ? -year + t(" BCE", " av. J.-C.") : year);
  const selected = pos === current ? now.day : results[0].civil.day;
  return (
    <List
      navigationTitle={t("Roman Calendar", "Calendrier romain")}
      isShowingDetail
      filtering={false}
      searchText={query}
      onSearchTextChange={(s) => {
        select(undefined);
        setQuery(s);
      }}
      onSelectionChange={(id) => select(id ?? undefined)}
      selectedItemId={selection ?? (query && !jump ? undefined : String(pos) + "/" + selected)}
      searchBarPlaceholder={t(
        "Month/year (03/-44) or search this month",
        "Mois/année (03/-44) ou recherche dans le mois",
      )}
    >
      <List.Section title={title} subtitle="⌘ ←   ·   ⌘ →">
        {results.map((r) => {
          const { day } = r.civil;
          const antique = fasti(r.julian, options.language);
          const exact = r.n === 1;
          const marker = { kal: t("Kalends", "Kalendes"), non: "Nones", id: "Ides" }[r.type];
          const event = year >= 1970 ? temporal(isoDate(r.civil), false, options.language).feast : "";
          const search = [day, r.abbreviated, r.latin, antique.event, event, exact && marker].join(" ");
          if (!jump && !search.toLowerCase().includes(query.trim().toLowerCase())) return null;
          const markdown = [
            "# " + formatCivilDate(r.civil, true),
            resultMarkdown(r),
            t("### Ancient Rome", "### Rome antique"),
            antique.event,
            antique.status,
            antique.cycle,
            t(
              "Annual events are shown for reference. The A–H cycle assumes a common year and does not reconstruct market dates.",
              "Repères annuels indicatifs sur la date romaine. Cycle A–H d’une année commune, sans reconstitution des marchés.",
            ),
            event && t("### General Calendar", "### Calendrier général"),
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
                  <Action.CopyToClipboard
                    title={t("Copy Roman Date", "Copier la date romaine")}
                    content={r.abbreviated + " " + r.yearAbbreviated}
                  />
                  <Action.CopyToClipboard
                    title={t("Copy Full Latin Date", "Copier le latin complet")}
                    content={r.full.join(" ")}
                  />
                  {pos > -752 * 12 && (
                    <Action
                      title={t("Previous Month", "Mois précédent")}
                      shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }}
                      onAction={() => move(pos - 1)}
                    />
                  )}
                  {pos < 3000 * 12 + 11 && (
                    <Action
                      title={t("Next Month", "Mois suivant")}
                      shortcut={{ modifiers: ["cmd"], key: "arrowRight" }}
                      onAction={() => move(pos + 1)}
                    />
                  )}
                  <Action
                    title={t("Today", "Aujourd’hui")}
                    shortcut={{ modifiers: ["cmd"], key: "t" }}
                    onAction={() => move(current)}
                  />
                  {year >= 1962 && (
                    <Action.Push title={t("1962 Missal", "Missel de 1962")} target={<Liturgy r={r} old />} />
                  )}
                  {year >= 1970 && (
                    <Action.Push
                      title={t("Current Roman Calendar", "Calendrier romain actuel")}
                      target={<Liturgy r={r} old={false} />}
                    />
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
