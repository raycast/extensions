import { Action, ActionPanel, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { APP_URL, getOverview, Metrics, platformLabel } from "./api";
import { change, lastDays } from "./format";

/** While an account is still being read, the command asks again this often, and this many times. */
const ASK_AGAIN_MS = 8_000;
const ASK_AGAIN_TIMES = 4;

const STATUS = {
  ready: undefined,
  preparing: "Reading the numbers…",
  reconnect: "Reconnect this account in the app",
  error: "The network sent no numbers",
};

const ROWS: [Exclude<keyof Metrics, "followers">, string][] = [
  ["reach", "Reach"],
  ["views", "Views"],
  ["engagement", "Engagement"],
  ["followerGain", "New followers"],
  ["posts", "Posts published"],
];

function MetricsDetail({ metrics, note }: { metrics: Metrics; note?: string }) {
  return (
    <List.Item.Detail
      metadata={
        <List.Item.Detail.Metadata>
          {note ? <List.Item.Detail.Metadata.Label title="Status" text={note} /> : null}
          {typeof metrics.followers === "number" ? (
            <List.Item.Detail.Metadata.Label title="Followers" text={metrics.followers.toLocaleString()} />
          ) : null}
          {ROWS.map(([key, title]) => {
            const metric = metrics[key];
            const compared = metric ? change(metric.current, metric.previous) : "";
            return (
              <List.Item.Detail.Metadata.Label
                key={key}
                title={title}
                text={
                  metric ? `${metric.current.toLocaleString()}${compared ? `  (${compared})` : ""}` : "Not reported"
                }
              />
            );
          })}
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label title="In brackets" text="Compared with the period before" />
        </List.Item.Detail.Metadata>
      }
    />
  );
}

export default function Command() {
  const [days, setDays] = useState("28");
  const { data, isLoading, error, revalidate } = usePromise(
    (days: string) => getOverview(lastDays(Number(days))),
    [days],
    { failureToastOptions: { title: "Could not load your analytics" } },
  );

  const asked = useRef(0);
  useEffect(() => {
    asked.current = 0;
  }, [days]);
  useEffect(() => {
    if (!data?.pending || asked.current >= ASK_AGAIN_TIMES) return;
    const timer = setTimeout(() => {
      asked.current += 1;
      revalidate();
    }, ASK_AGAIN_MS);
    return () => clearTimeout(timer);
  }, [data]);

  const actions = (
    <ActionPanel>
      <Action.OpenInBrowser title="Open Full Analytics" url={`${APP_URL}/analytics`} />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </ActionPanel>
  );

  return (
    <List
      isLoading={isLoading || Boolean(data?.pending)}
      isShowingDetail={Boolean(data) && !error}
      searchBarPlaceholder="Search accounts"
      searchBarAccessory={
        <List.Dropdown tooltip="Period" defaultValue="28" onChange={setDays}>
          <List.Dropdown.Item title="Last 7 Days" value="7" />
          <List.Dropdown.Item title="Last 28 Days" value="28" />
          <List.Dropdown.Item title="Last 90 Days" value="90" />
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not load your analytics"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : null}
      {data && !error ? (
        <>
          <List.Item
            icon={Icon.BarChart}
            title="All Accounts"
            detail={<MetricsDetail metrics={data.totals} />}
            actions={actions}
          />
          <List.Section title="Accounts">
            {data.accounts.map((account) => (
              <List.Item
                key={account.id}
                icon={account.status === "ready" ? Icon.Person : Icon.Warning}
                title={account.name}
                subtitle={platformLabel(account.platform)}
                keywords={[platformLabel(account.platform)]}
                detail={
                  <MetricsDetail metrics={{ ...account.metrics, posts: account.posts }} note={STATUS[account.status]} />
                }
                actions={actions}
              />
            ))}
          </List.Section>
        </>
      ) : null}
    </List>
  );
}
