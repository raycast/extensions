import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { client, useBusinesses } from "./lib/business";
import { PERIODS, PeriodId, businessLabel, formatDate, periodRange, stars, summaryText } from "./lib/format";
import { ChangeBusinessSubmenu, PreferencesAction } from "./components/BusinessActions";
import { ErrorEmptyView, NoBusinessEmptyView } from "./components/ErrorView";

export default function Command() {
  const { businesses, business, isLoading: loadingBusinesses, error, setBusiness, revalidate } = useBusinesses();
  const [period, setPeriod] = useState<PeriodId>("30d");

  const {
    data: result,
    isLoading,
    error: summaryError,
    revalidate: reload,
  } = useCachedPromise(
    async (company: string, id: PeriodId) => {
      const range = periodRange(id);
      return { company, summary: await client().reviewSummary(company, range.from, range.to) };
    },
    [business?.uuid ?? "", period],
    { execute: Boolean(business), keepPreviousData: true },
  );

  // Never show one business's counts under another business's name while the new summary loads.
  const data = result && result.company === business?.uuid ? result.summary : undefined;

  const actions = (copy?: string) => (
    <ActionPanel>
      {copy ? <Action.CopyToClipboard title="Copy Summary" content={copy} /> : null}
      <ChangeBusinessSubmenu businesses={businesses} current={business} onChange={setBusiness} />
      <Action title="Reload" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={reload} />
      <PreferencesAction />
    </ActionPanel>
  );

  const copy = data && business ? summaryText(businessLabel(business), data) : undefined;
  const maxStar = data ? Math.max(1, ...["1", "2", "3", "4", "5"].map((s) => data.by_rating[s] ?? 0)) : 1;

  return (
    <List
      isLoading={loadingBusinesses || (Boolean(business) && isLoading)}
      searchBarPlaceholder="Filter summary rows"
      searchBarAccessory={
        <List.Dropdown tooltip="Period" value={period} onChange={(value) => setPeriod(value as PeriodId)}>
          {PERIODS.map((item) => (
            <List.Dropdown.Item key={item.id} value={item.id} title={item.title} />
          ))}
        </List.Dropdown>
      }
    >
      {error ? (
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : !loadingBusinesses && !business ? (
        <NoBusinessEmptyView />
      ) : summaryError && !isLoading ? (
        <ErrorEmptyView error={summaryError} onRetry={reload} />
      ) : data && business ? (
        <>
          <List.Section
            title={businessLabel(business)}
            subtitle={`${formatDate(`${data.from}T12:00:00`)} to ${formatDate(`${data.to}T12:00:00`)}`}
          >
            <List.Item
              icon={Icon.SpeechBubble}
              title="Reviews"
              accessories={[{ text: String(data.total) }]}
              actions={actions(copy)}
            />
            <List.Item
              icon={Icon.Star}
              title="Average Rating"
              subtitle={data.average_rating !== null ? stars(data.average_rating) : undefined}
              accessories={[{ text: data.average_rating !== null ? data.average_rating.toFixed(2) : "No ratings" }]}
              actions={actions(copy)}
            />
            {typeof data.unanswered === "number" ? (
              <List.Item
                icon={Icon.Reply}
                title="Without a Reply"
                accessories={[{ text: String(data.unanswered) }]}
                actions={actions(copy)}
              />
            ) : null}
          </List.Section>
          <List.Section title="Per Star">
            {["5", "4", "3", "2", "1"].map((star) => {
              const count = data.by_rating[star] ?? 0;
              return (
                <List.Item
                  key={star}
                  icon={Icon.Star}
                  title={star === "1" ? "1 Star" : `${star} Stars`}
                  subtitle={"▇".repeat(Math.round((count / maxStar) * 20))}
                  accessories={[{ text: String(count) }]}
                  actions={actions(copy)}
                />
              );
            })}
          </List.Section>
          <List.Section title="Per Site">
            {data.by_platform.map((site, index) => (
              <List.Item
                key={`${site.platform ?? "site"}-${index}`}
                icon={Icon.Globe}
                title={site.name ?? site.platform ?? "Other"}
                accessories={[
                  ...(typeof site.average_rating === "number"
                    ? [{ text: `${site.average_rating.toFixed(2)} ★`, tooltip: "Average rating" }]
                    : []),
                  { text: String(site.count ?? 0), tooltip: "Reviews" },
                ]}
                actions={actions(copy)}
              />
            ))}
          </List.Section>
        </>
      ) : null}
    </List>
  );
}
