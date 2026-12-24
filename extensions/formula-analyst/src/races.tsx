import { List } from "@raycast/api";
import { useState } from "react";
import { Answer, Index, Round, useAnswer } from "./api";
import { Problem } from "./problem";

export type Race = Round & { year: number };

export function findNext(index: Index): Race | undefined {
  return allRaces(index).find((race) => race.year === index.next?.year && race.round === index.next.round);
}

/** The newest race with a prediction. */
export function findLatest(index: Index): Race | undefined {
  return allRaces(index).find((race) => race.prediction);
}

/** Newest first. */
function allRaces(index: Index): Race[] {
  return index.seasons.flatMap(({ year, rounds }) => rounds.map((round) => ({ ...round, year })).reverse());
}

const key = (race: Race) => `${race.year}/${race.round}`;

/** A race picker and the chosen race's answer. */
export function useRace<T>(answer: Answer, options: { startAtNext?: boolean } = {}) {
  const index = useAnswer<Index>("index.json");
  const [chosen, setChosen] = useState<string>();
  const races = index.data ? allRaces(index.data) : [];
  const next = index.data && options.startAtNext ? findNext(index.data) : undefined;
  const race = races.find((race) => key(race) === chosen) ?? next ?? races.find((race) => race[answer]) ?? races[0];
  const file = useAnswer<T>(race?.[answer] ? `${key(race)}/${answer}.json` : null);

  const isLoading = index.isLoading || file.isLoading;
  const picker = race && (
    <List.Dropdown tooltip="Race" value={key(race)} onChange={setChosen}>
      {index.data?.seasons.map(({ year }) => (
        <List.Dropdown.Section key={year} title={String(year)}>
          {races
            .filter((race) => race.year === year)
            .map((race) => (
              <List.Dropdown.Item key={key(race)} value={key(race)} title={`${race.event} ${year}`} />
            ))}
        </List.Dropdown.Section>
      ))}
    </List.Dropdown>
  );
  const retry = () => {
    index.revalidate();
    if (race?.[answer]) file.revalidate();
  };
  const error = index.data ? file.error : index.error;
  const empty = !isLoading && !file.data && (
    <Problem
      error={error}
      onRetry={retry}
      description={race ? whyMissing(race, answer) : "No races are published yet."}
    />
  );
  const season = races
    .filter(({ year, prediction }) => year === race?.year && prediction)
    .map(({ round, event, raced }) => ({ round, event, raced }))
    .reverse();
  return { race, season, data: file.data, isLoading, picker, empty };
}

function whyMissing(race: Race, answer: Answer): string {
  if (answer === "prediction") {
    return race.raced
      ? `There is no prediction for the ${race.year} ${race.event}.`
      : `The ${race.event} is predicted after qualifying. The race is on ${raceDay(race)}.`;
  }
  if (!race.raced) return `The ${race.event} hasn't been run. The race is on ${raceDay(race)}.`;
  if (answer === "strategy" && race.tyres) {
    return "This race had too little dry running or too few timed stops to compare strategies.";
  }
  return `The tire model has no data for the ${race.year} ${race.event}. It starts in 2019.`;
}

export function raceDay(race: Race): string {
  return new Date(race.date).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}
