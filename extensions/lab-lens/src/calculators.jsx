import React, { useState } from "react";
import {
  Action,
  ActionPanel,
  List,
  Icon,
  Color,
  getPreferenceValues,
} from "@raycast/api";
import { Calculator, Result } from "./Calculator";
import { calculators, calculate } from "./calcs.mjs";
import { useFavourites, settings } from "./Favourites";
import { Note, calculatorDisclaimer } from "./Native";
export default function Calculators({ arguments: args, launchContext }) {
  const [text, set] = useState(
    (typeof args?.query === "string" && args.query.trim()) ||
      launchContext?.test ||
      "",
  );
  const { favourites, extras, jump } = useFavourites("calc", set);
  const { egfrEquation } = getPreferenceValues();
  const q = text.toLowerCase().trim().replace(/\s+/g, " ");
  const raw = q
    .replace(/^egfr (2009|2021)(?= |$)/, "egfr$1")
    .replace(
      /^egfr(?= |$)/,
      "egfr" + (egfrEquation === "2021" ? "2021" : "2009"),
    )
    .replace(/^map (\d+)\/(\d+)$/, "map $1 $2");
  const active = calculators.find((c) => raw.startsWith(c.id + " "));
  const candidates = active
    ? [active]
    : q === "egfr"
      ? calculators
          .slice()
          .filter((c) => c.id.startsWith(q))
          .sort((a, b) => Number(b.id === raw) - Number(a.id === raw))
      : calculators.filter(
          (c) =>
            !q ||
            c.id === raw ||
            c.id.includes(q) ||
            c.title.toLowerCase().includes(q),
        );

  return (
    <List
      filtering={false}
      navigationTitle="Clinical Calculators"
      searchText={text}
      onSearchTextChange={set}
      searchBarPlaceholder="Try bmi 80kg 180cm, egfr 60 m 90 or wells pe"
    >
      <List.EmptyView
        title="No matching calculator"
        description="Search by name or abbreviation."
        actions={<ActionPanel>{settings}</ActionPanel>}
      />
      {!q && favourites.length > 0 && (
        <List.Section title="Favourites">
          {favourites
            .filter((p) => calculators.some((c) => c.id === p.id))
            .map((p) => jump(p.k, p.id, p.title))}
        </List.Section>
      )}
      {candidates.length > 0 && (
        <List.Section
          title="Clinical calculators · Adults"
          subtitle="Return for details"
        >
          {candidates.map((c) => {
            const values = active
              ? raw.slice(c.id.length).trim().split(" ")
              : [];
            let answer, error;
            if (active)
              try {
                answer = calculate(c, values);
              } catch (e) {
                error = e.message;
              }
            return (
              <List.Item
                key={c.id}
                title={c.title}
                icon={Icon.Calculator}
                subtitle={
                  error
                    ? c.inputs.map((x) => x.title).join(" · ") + " · " + error
                    : c.id
                }
                accessories={
                  answer ? [{ tag: { value: answer, color: Color.Blue } }] : []
                }
                actions={
                  <ActionPanel>
                    {answer && (
                      <Action.Push
                        title="Inspect Calculation"
                        target={<Result calc={c} values={values} />}
                      />
                    )}
                    <Action.Push
                      title="Open Calculator"
                      target={<Calculator calc={c} />}
                    />
                    <Action.Push
                      title="View Method"
                      target={
                        <Note
                          disclaimer={calculatorDisclaimer}
                          title={c.title}
                          body={c.formula + "\n\n" + c.note}
                          source={new URL(c.url).hostname}
                        />
                      }
                    />
                    {extras("calc", c.id, c.title)}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
