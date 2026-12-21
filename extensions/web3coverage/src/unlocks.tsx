import { Action, ActionPanel, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { callTool, usd } from "./api";
import { ErrorEmpty } from "./error-view";

type Unlocks = {
  unlocks: {
    token: string;
    symbol: string;
    date_utc: string;
    tokens: number;
    value_usd: number;
    pct_of_supply: number;
  }[];
};

export default function Command() {
  const { data, isLoading, error, revalidate } = usePromise(() =>
    callTool<Unlocks>("get_token_unlocks", { days: 30, limit: 50 }),
  );
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter unlocks">
      {error && !data ? <ErrorEmpty error={error} retry={revalidate} /> : null}
      {(data?.unlocks || []).map((u) => (
        <List.Item
          key={u.symbol + u.date_utc}
          title={u.symbol}
          subtitle={u.token}
          keywords={[u.token]}
          accessories={[
            { text: usd(u.value_usd) },
            { text: `${u.pct_of_supply}% of supply` },
            { date: new Date(u.date_utc) },
          ]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                title="Open Unlock Calendar"
                url="https://web3coverage.com/en/unlocks?utm_source=raycast&utm_medium=addon&utm_campaign=unlocks"
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
