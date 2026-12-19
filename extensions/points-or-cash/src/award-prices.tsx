import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { callTool, SITE } from "./api";

// Routes the award_chart tool prices: where the trip starts and where it goes.
const MARKETS: [string, [string, string][]][] = [
  [
    "From the US",
    [
      ["us_europe", "US to Europe"],
      ["us_japan_north_asia", "US to Japan and North Asia"],
      ["us_southeast_asia", "US to Southeast Asia"],
      ["us_middle_east_india", "US to the Middle East and India"],
      ["us_south_america", "US to South America"],
      ["us_caribbean_mexico", "US to the Caribbean and Mexico"],
      ["us_hawaii", "US to Hawaii"],
      ["us_domestic", "Within the US"],
    ],
  ],
  [
    "From Europe",
    [
      ["eu_north_america", "Europe to North America"],
      ["eu_north_asia", "Europe to North Asia"],
      ["eu_southeast_asia", "Europe to Southeast Asia"],
      ["eu_middle_east", "Europe to the Middle East"],
      ["eu_india", "Europe to India"],
      ["eu_africa", "Europe to Africa"],
      ["eu_australia", "Europe to Australia"],
      ["eu_south_america", "Europe to South America"],
      ["eu_caribbean_mexico", "Europe to the Caribbean and Mexico"],
      ["eu_europe", "Within Europe"],
    ],
  ],
  [
    "From Canada",
    [
      ["ca_europe", "Canada to Europe"],
      ["ca_asia", "Canada to Asia"],
      ["ca_domestic", "Within Canada"],
    ],
  ],
  [
    "From Australia and New Zealand",
    [
      ["au_north_america", "Australia to North America"],
      ["au_asia", "Australia to Asia"],
      ["au_europe", "Australia to Europe"],
      ["au_domestic", "Within Australia"],
    ],
  ],
  [
    "From Asia",
    [
      ["asia_north_america", "Asia to North America"],
      ["asia_europe", "Asia to Europe"],
      ["asia_australia", "Asia to Australia"],
      ["asia_asia", "Within Asia"],
    ],
  ],
  [
    "From the Middle East",
    [
      ["me_europe", "Middle East to Europe"],
      ["me_asia", "Middle East to Asia"],
      ["me_north_america", "Middle East to North America"],
    ],
  ],
  [
    "From India",
    [
      ["in_europe", "India to Europe"],
      ["in_north_america", "India to North America"],
      ["in_asia", "India to Asia"],
      ["in_domestic", "Within India"],
    ],
  ],
  [
    "From Latin America",
    [
      ["latam_north_america", "Latin America to North America"],
      ["latam_europe", "Latin America to Europe"],
      ["latam_latam", "Within Latin America"],
    ],
  ],
];
const CABINS: [string, string][] = [
  ["economy", "Economy"],
  ["business", "Business"],
];

type Price = {
  program: string;
  name: string;
  model: string;
  price: string | null;
  taxes: string | null;
  as_of: string;
  confidence: string;
  notes: string | null;
};
type Result = {
  as_of: string;
  market_label: string;
  cabin: string;
  prices: Price[];
  sweet_spots?: unknown[];
  caveat: string;
};

const num = (p: string | null) => (p && /^\d+$/.test(p) ? Number(p) : null);

export default function Command() {
  const [choice, setChoice] = useCachedState<string>("route", "us_europe|business");
  const [market, cabin] = choice.split("|");
  const { data, isLoading, error, revalidate } = useCachedPromise(
    (m: string, c: string) => callTool<Result>("award_chart", { market: m, cabin: c, programs: [] }),
    [market, cabin],
  );
  const priced = (data?.prices ?? [])
    .filter((p) => num(p.price) != null)
    .sort((a, b) => (num(a.price) ?? 0) - (num(b.price) ?? 0));
  const notPriced = (data?.prices ?? []).filter((p) => num(p.price) == null);
  return (
    <List
      isLoading={isLoading}
      isShowingDetail
      searchBarPlaceholder="Filter programs"
      searchBarAccessory={
        <List.Dropdown tooltip="Route and cabin" value={choice} onChange={setChoice}>
          {MARKETS.map(([region, list]) => (
            <List.Dropdown.Section key={region} title={region}>
              {list.flatMap(([id, name]) =>
                CABINS.map(([c, label]) => (
                  <List.Dropdown.Item key={`${id}|${c}`} value={`${id}|${c}`} title={`${name}, ${label}`} />
                )),
              )}
            </List.Dropdown.Section>
          ))}
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not load award prices"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : null}
      <List.Section title={data ? `${data.market_label}, ${data.cabin}: one way, saver` : ""}>
        {priced.map((p) => (
          <List.Item
            key={p.program}
            title={p.name}
            accessories={[{ text: `${Number(p.price).toLocaleString("en-US")}` }]}
            detail={
              <List.Item.Detail
                markdown={`## ${p.name}\n\n**${Number(p.price).toLocaleString("en-US")}** points or miles, one way, saver, before taxes.\n\n${p.notes ?? ""}\n\n${data?.caveat ?? ""}`}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Taxes and fees" text={p.taxes ?? "not stated"} />
                    <List.Item.Detail.Metadata.Label title="Pricing" text={p.model} />
                    <List.Item.Detail.Metadata.TagList title="Confidence">
                      <List.Item.Detail.Metadata.TagList.Item
                        text={p.confidence}
                        color={p.confidence === "high" ? Color.Green : Color.Orange}
                      />
                    </List.Item.Detail.Metadata.TagList>
                    <List.Item.Detail.Metadata.Label title="As of" text={p.as_of} />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open Award Charts"
                  url={`${SITE}/airline-award-charts?utm_source=raycast`}
                />
                <Action.OpenInBrowser
                  title="Ask Mila If Points Beat Cash"
                  icon={Icon.Message}
                  url={`${SITE}/gate?utm_source=raycast`}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Not priced (no published chart)">
        {notPriced.map((p) => (
          <List.Item
            key={p.program}
            title={p.name}
            icon={Icon.QuestionMarkCircle}
            detail={<List.Item.Detail markdown={`## ${p.name}\n\n${p.notes ?? "No published chart."}`} />}
          />
        ))}
      </List.Section>
    </List>
  );
}
