import { Action, ActionPanel, Detail, Icon, LaunchProps, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { callOpenTool, type Json } from "./lib/api";
import { ErrorDetail } from "./lib/errors";
import { arr, gbp, obj, plain, str, table } from "./lib/format";

function pct(value: unknown): string {
  return typeof value === "number" ? `${value.toFixed(1)}%` : "";
}

/** A ranked figure: the council's value and where it stands in its region and Great Britain. */
function ranked(value: unknown, show: (v: unknown) => string): string {
  const r = obj(value);
  if (r.value == null) return "";
  return [show(r.value), str(r.regionRank), str(r.gbRank)].filter(Boolean).join(" · ");
}

function areaMarkdown(a: Json): string {
  const prices = obj(a.prices);
  const rents = obj(a.rents);
  const figures = obj(a.figures);
  const postcode = obj(a.postcode);
  const title = [str(a.town), str(a.council)].filter(Boolean).join(", ");

  const headline: [string, string][] = (
    [
      ["Median price", ranked(figures.medianPrice, gbp)],
      ["Average rent", ranked(figures.averageRent, (v) => `${gbp(v)} pcm`)],
      ["Terrace yield", ranked(figures.terraceYieldPct, pct)],
      ["All homes yield", ranked(figures.allHomesYieldPct, pct)],
      ["Price change, 1 year", ranked(figures.priceChange1yPct, pct)],
      ["Price change, 5 years", ranked(figures.priceChange5yPct, pct)],
      ["Price change, 10 years", ranked(figures.priceChange10yPct, pct)],
      ["Sales, 12 months", ranked(figures.sales12Months, plain)],
    ] as [string, string][]
  ).filter(([, v]) => v);

  const byType = arr(prices.byType).map((t) => {
    const row = obj(t);
    return [
      str(row.type),
      [gbp(row.price), row.rentForThem ? `${gbp(row.rentForThem)} pcm` : "", pct(row.grossYieldPct)]
        .filter(Boolean)
        .join(" · "),
    ] as [string, string];
  });

  const rentRows = (
    [
      ["1 bed", rents.oneBed],
      ["2 bed", rents.twoBed],
      ["3 bed", rents.threeBed],
      ["4+ bed", rents.fourPlusBed],
    ] as [string, unknown][]
  )
    .filter(([, v]) => typeof v === "number")
    .map(([k, v]) => [k, `${gbp(v)} pcm`] as [string, string]);

  const towns = arr(a.towns).map((t) => {
    const row = obj(t);
    return [
      str(row.name),
      [gbp(row.medianPrice), row.medianTerrace ? `terrace ${gbp(row.medianTerrace)}` : ""].filter(Boolean).join(" · "),
    ] as [string, string];
  });

  const rules = arr(a.landlordRules).map((r) => {
    const row = obj(r);
    return `- **${str(row.q)}** ${str(row.a)}`;
  });

  const patch = (label: string, value: unknown) => {
    const p = obj(value);
    if (!p.area) return "";
    return `**${label} ${str(p.area)}:** median ${gbp(p.medianPrice)} from ${plain(p.salesLast12Months)} sales in 12 months`;
  };

  return [
    `# ${title || "Area market"}`,
    plain(a.summary) ? arr(a.summary).map(str).join(" ") || str(a.summary) : "",
    postcode.asked
      ? [patch("Sector", postcode.sector), patch("District", postcode.district)].filter(Boolean).join("\n\n")
      : "",
    headline.length ? `## The area\n\n${table(["Figure", "Value · ranking"], headline)}` : "",
    byType.length ? `## By type\n\n${table(["Type", "Price · rent · yield"], byType)}` : "",
    rentRows.length ? `## Rents\n\n${str(rents.source)}\n\n${table(["Bedrooms", "Rent"], rentRows)}` : "",
    towns.length ? `## Towns\n\n${table(["Town", "Median"], towns)}` : "",
    rules.length ? `## Landlord rules\n\n${rules.join("\n")}` : "",
    str(prices.basis) ? `_Prices: ${str(prices.basis)}._` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** `nested`: pushed from a choice of places, so it may name itself; the command's root keeps Raycast's title. */
function AreaDetail({ place, nested = false }: { place: string; nested?: boolean }) {
  const { data, isLoading, error, revalidate } = usePromise(
    (p: string) => callOpenTool("area_market", { place: p }),
    [place],
  );
  if (error) return <ErrorDetail error={error} onRetry={revalidate} />;
  const choices = arr(data?.choices).map(obj);
  if (data && choices.length) {
    return (
      <List navigationTitle={nested ? `Which ${place}?` : undefined}>
        {choices.map((c) => {
          const name = str(c.town) || str(c.council);
          // The council, which the server resolves by itself: the town's name would bring this list back.
          const target = str(c.council) || name;
          return (
            <List.Item
              key={`${str(c.slug)}-${name}`}
              icon={Icon.Map}
              title={name}
              subtitle={str(c.town) ? str(c.council) : undefined}
              actions={
                <ActionPanel>
                  <Action.Push title="Show Area" target={<AreaDetail place={target} nested />} />
                </ActionPanel>
              }
            />
          );
        })}
      </List>
    );
  }
  const found = Boolean(data && (data.council || data.prices));
  return (
    <Detail
      isLoading={isLoading}
      markdown={
        data
          ? found
            ? areaMarkdown(data)
            : `# ${place}\n\n${str(data.message) || "No area of that name in Great Britain."}`
          : ""
      }
      metadata={
        found && data ? (
          <Detail.Metadata>
            {str(data.region) ? <Detail.Metadata.Label title="Region" text={str(data.region)} /> : null}
            {str(data.country) ? <Detail.Metadata.Label title="Country" text={str(data.country)} /> : null}
            {str(obj(data.dataDates).salesTo) ? (
              <Detail.Metadata.Label title="Sales to" text={str(obj(data.dataDates).salesTo)} />
            ) : null}
            {str(data.url) ? (
              <Detail.Metadata.Link title="Market Atlas" target={str(data.url)} text="Open on What Property" />
            ) : null}
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        str(data?.url) ? (
          <ActionPanel>
            <Action.OpenInBrowser title="Open in Market Atlas" url={str(data?.url)} />
            <Action.CopyToClipboard title="Copy Link" content={str(data?.url)} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

export default function Command(props: LaunchProps<{ arguments: Arguments.AreaMarket }>) {
  return <AreaDetail place={props.arguments.place.trim()} />;
}
