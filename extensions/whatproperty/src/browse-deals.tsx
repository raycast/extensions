import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { callOpenTool, type Json, ToolError } from "./lib/api";
import { ErrorEmptyView } from "./lib/errors";
import { arr, gbp, NOT_ADVICE, obj, scoreText, str, STRATEGIES, table, verdictIcon } from "./lib/format";

type Deal = {
  home: string;
  town: string;
  askingPrice: number;
  reducedFrom?: number;
  guidePrice?: boolean;
  score: number | null;
  scoredAs: string;
  pursueFor: string[];
  figures: { label: string; value: string; note?: string }[];
  yield?: string;
  confidence?: unknown;
  evidence?: unknown;
  checked: string;
  url: string;
};

type Browse = { place: string; found: number; inPlace: number; deals: Deal[]; page: string; note: string };

function dealMarkdown(deal: Deal, note: string): string {
  const price = `${deal.guidePrice ? "Guide " : ""}${gbp(deal.askingPrice)}${
    deal.reducedFrom ? ` (reduced from ${gbp(deal.reducedFrom)})` : ""
  }`;
  const figures = arr(deal.figures).map((f) => {
    const row = obj(f);
    return [str(row.label), [str(row.value), str(row.note)].filter(Boolean).join(" · ")] as [string, string];
  });
  return [
    `## ${deal.home}, ${deal.town}`,
    `**${price}** · ${scoreText(deal.score)}/100 ${deal.scoredAs}`,
    deal.pursueFor.length ? `Pursue for: ${deal.pursueFor.join(", ")}` : "",
    deal.yield ? deal.yield : "",
    table(["Figure", "Value"], figures),
    `Checked ${new Date(deal.checked).toLocaleDateString("en-GB")}. Open it to add the full check, with the address and agent, to your account.`,
    note ? `_${note}_` : NOT_ADVICE,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** The places browse_deals says have deals today, from its refusal of an unknown place. */
function placesWithDeals(message: string): string {
  const match = /Places with deals today: ([^.]+)\./.exec(message);
  return match && match[1] !== "none" ? `\n\nPlaces with deals today: ${match[1]}.` : "";
}

export default function Command() {
  const [place, setPlace] = useState("");
  const [strategy, setStrategy] = useState("");
  const { data, isLoading, error, revalidate } = useCachedPromise(
    (p: string, s: string) => {
      const args: Json = { limit: 20 };
      if (p.trim()) args.place = p.trim();
      if (s) args.strategy = s;
      return callOpenTool<Browse>("browse_deals", args);
    },
    [place, strategy],
    { keepPreviousData: true },
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={Boolean(data?.deals.length)}
      throttle
      searchText={place}
      onSearchTextChange={setPlace}
      searchBarPlaceholder="Region, city or town (blank for the whole UK)"
      searchBarAccessory={
        <List.Dropdown tooltip="Strategy" storeValue onChange={setStrategy}>
          <List.Dropdown.Item title="Every Strategy" value="" />
          {STRATEGIES.map((s) => (
            <List.Dropdown.Item key={s.value} title={s.title} value={s.value} />
          ))}
        </List.Dropdown>
      }
    >
      {error instanceof ToolError && !error.planRequired && place.trim() ? (
        // A place the directory has no page for, often one half typed: say so, not "went wrong".
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={`No deal page for "${place.trim()}"`}
          description={`Type a region, city or town in full, or clear the search for the whole UK.${placesWithDeals(error.message)}`}
        />
      ) : error ? (
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : (
        <>
          <List.EmptyView
            icon={Icon.House}
            title={isLoading ? "Finding checked deals…" : "No checked deals here today"}
            description="Try a wider area or another strategy. New deals are checked every day."
            actions={
              data?.page ? (
                <ActionPanel>
                  <Action.OpenInBrowser title="Open Deal Directory" url={data.page} />
                </ActionPanel>
              ) : undefined
            }
          />
          <List.Section title={data ? `${data.place} · best score first` : undefined}>
            {data?.deals.map((deal) => (
              <List.Item
                key={deal.url}
                icon={verdictIcon("pursue")}
                title={gbp(deal.askingPrice)}
                subtitle={`${deal.home}, ${deal.town}`}
                accessories={[
                  {
                    text: `${scoreText(deal.score)} ${deal.scoredAs.replace(/^as an? /i, "")}`,
                    tooltip: `${scoreText(deal.score)}/100 ${deal.scoredAs}`,
                  },
                ]}
                detail={<List.Item.Detail markdown={dealMarkdown(deal, data.note)} />}
                actions={
                  <ActionPanel>
                    <Action.OpenInBrowser title="Open Deal" url={deal.url} />
                    <Action.OpenInBrowser
                      title="Open Deal Directory"
                      url={data.page}
                      shortcut={Keyboard.Shortcut.Common.OpenWith}
                    />
                    <Action.CopyToClipboard title="Copy Link" content={deal.url} />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}
