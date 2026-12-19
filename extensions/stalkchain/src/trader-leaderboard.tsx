import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { useState } from "react";
import { useTool } from "./api";
import { ErrorActions, errorTitle } from "./error-actions";
import { num, usd } from "./format";
import { TraderReportDetail } from "./trader-report";

type Window = "24h" | "7d" | "30d" | "all";

interface Trader {
  rank: number;
  handle: string;
  userId?: string;
  displayName?: string;
  pnlUsd?: number | null;
  volumeUsd?: number | null;
  trades?: number | null;
  followers?: number | null;
  verified?: boolean;
}

interface Leaderboard {
  window?: Window;
  count?: number;
  traders?: Trader[];
}

const WINDOWS: Array<{ title: string; value: Window }> = [
  { title: "24 Hours", value: "24h" },
  { title: "7 Days", value: "7d" },
  { title: "30 Days", value: "30d" },
  { title: "All Time", value: "all" },
];

export default function Command() {
  const [window, setWindow] = useState<Window>("7d");
  // One call per window choice: the board is cached for five minutes upstream and the search text only filters locally.
  const { data, isLoading, error, revalidate } = useTool<Leaderboard>("stalkchain_fomo_leaderboard", {
    window,
    limit: 100,
  });
  const traders = data?.data?.traders ?? [];

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter traders by handle"
      searchBarAccessory={
        <List.Dropdown tooltip="Window" value={window} onChange={(v) => setWindow(v as Window)}>
          {WINDOWS.map((w) => (
            <List.Dropdown.Item key={w.value} title={w.title} value={w.value} />
          ))}
        </List.Dropdown>
      }
    >
      {error && !traders.length ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={errorTitle(error, "Could not load the leaderboard")}
          description={error.message}
          actions={<ErrorActions error={error} onRetry={revalidate} />}
        />
      ) : (
        <List.EmptyView icon={Icon.Trophy} title="No traders in this window" />
      )}
      {traders.map((t) => (
        <List.Item
          key={`${t.rank}-${t.handle}`}
          icon={{ source: Icon.Person, tintColor: t.verified ? Color.Blue : undefined }}
          title={`#${t.rank} @${t.handle}`}
          subtitle={t.displayName && t.displayName !== t.handle ? t.displayName : undefined}
          keywords={[t.handle, t.displayName ?? ""]}
          accessories={[
            { text: `${num(t.trades)} trades`, tooltip: "Trades" },
            { text: `${num(t.followers)} followers`, tooltip: "Followers" },
            {
              tag: {
                value: usd(t.pnlUsd, { sign: true }),
                color: (t.pnlUsd ?? 0) >= 0 ? Color.Green : Color.Red,
              },
              tooltip: "PnL for this window",
            },
          ]}
          actions={
            <ActionPanel>
              <Action.Push
                title="Show Trader Report"
                icon={Icon.Document}
                target={<TraderReportDetail handle={t.handle} />}
              />
              <Action.CopyToClipboard title="Copy Handle" content={t.handle} />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
