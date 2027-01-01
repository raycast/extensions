import { useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, LaunchProps, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { keywordPopularity, parseKeywords, type Popularity } from "./api";
import { Ranking } from "./app-rank";
import { CountryDropdown, countryName } from "./countries";

const LIMIT = 20;

const color = (value: number) => (value >= 40 ? Color.Green : value >= 20 ? Color.Yellow : Color.SecondaryText);

function accessories(row: Popularity): List.Item.Accessory[] {
  if (row.estimate === null)
    return [{ text: "No estimate right now", tooltip: "Try again later: this does not mean that nobody searches it" }];
  return [
    ...(row.approximate ? [{ text: "approximate", tooltip: "A rougher estimate for this term or country" }] : []),
    { tag: { value: String(row.estimate), color: color(row.estimate) }, tooltip: "Popularity from 5 to 100" },
  ];
}

export default function Command(props: LaunchProps<{ arguments: Arguments.KeywordPopularity }>) {
  const all = parseKeywords(props.arguments.keywords);
  const terms = all.slice(0, LIMIT);
  const [country, setCountry] = useState<string>();
  const { data, error, isLoading, revalidate } = usePromise(
    (list: string, code?: string) => keywordPopularity(list.split(","), code ?? "us"),
    [terms.join(","), country],
    { execute: Boolean(country) && terms.length > 0 },
  );

  return (
    <List
      isLoading={terms.length > 0 && (isLoading || !country)}
      searchBarPlaceholder="Filter keywords"
      searchBarAccessory={<CountryDropdown onChange={setCountry} />}
    >
      <List.EmptyView
        icon={error ? Icon.Warning : Icon.MagnifyingGlass}
        title={error ? "Popularity Is Not Available" : terms.length ? "Estimating Popularity…" : "No Keywords"}
        description={
          error?.message ?? (terms.length ? "New terms take a few seconds." : "Type keywords separated by commas.")
        }
        actions={
          error && (
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          )
        }
      />
      <List.Section
        title={country && countryName(country)}
        subtitle={all.length > LIMIT ? `First ${LIMIT} of ${all.length} keywords` : "Estimated popularity, 5–100"}
      >
        {!error &&
          country &&
          data?.map((row) => (
            <List.Item
              key={row.keyword}
              title={row.keyword}
              accessories={accessories(row)}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Show Ranking Apps"
                    icon={Icon.List}
                    target={
                      <Ranking term={row.keyword} country={country} navigationTitle={`Rankings for “${row.keyword}”`} />
                    }
                  />
                  <Action.CopyToClipboard title="Copy Keyword" content={row.keyword} />
                  <Action.CopyToClipboard
                    title="Copy All as Table"
                    content={data.map((r) => `${r.keyword}\t${r.estimate ?? ""}`).join("\n")}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                </ActionPanel>
              }
            />
          ))}
      </List.Section>
    </List>
  );
}
