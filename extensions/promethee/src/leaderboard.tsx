import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useState } from "react";

import { historyNotice } from "./api/parse";
import { fetchLeaderboard } from "./api/promethee";
import type { Leaderboard } from "./api/types";
import { DisconnectAction, ErrorList } from "./components/feedback";
import { formatTimestamp } from "./lib/dates";
import { useAsyncData } from "./lib/use-async";

const PERIODS: { title: string; value: Leaderboard["period"] }[] = [
  { title: "League", value: "league" },
  { title: "Week", value: "week" },
  { title: "Month", value: "month" },
];

export default function Command() {
  const [period, setPeriod] = useState<Leaderboard["period"]>("league");
  const [nonce, setNonce] = useState(0);
  const state = useAsyncData(`${period}:${nonce}`, () => fetchLeaderboard(period));
  if (state.isLoading && !state.data) {
    return <List isLoading navigationTitle="Leaderboard" searchBarPlaceholder="Search standings" />;
  }
  if (state.error) return <ErrorList error={state.error} onRetry={() => setNonce((value) => value + 1)} />;

  const board = state.data;
  const notice = board ? historyNotice(board.history, formatTimestamp) : undefined;
  const you = board?.entries.find((entry) => entry.isYou);

  return (
    <List
      isLoading={state.isLoading}
      navigationTitle="Leaderboard"
      searchBarPlaceholder="Search standings"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Leaderboard"
          value={period}
          onChange={(value) => setPeriod(value as Leaderboard["period"])}
        >
          {PERIODS.map((item) => (
            <List.Dropdown.Item key={item.value} title={item.title} value={item.value} />
          ))}
        </List.Dropdown>
      }
    >
      {notice ? (
        <List.Section title="Plan">
          <List.Item icon={Icon.Info} title={notice} />
        </List.Section>
      ) : null}
      <List.Section title="Your Standing">
        <List.Item
          title={rankTitle(board)}
          subtitle={board?.league || you?.league || (period === "league" ? "League" : undefined)}
          accessories={pointsAccessory(board)}
          icon={Icon.Trophy}
          actions={<Refresh onRefresh={() => setNonce((value) => value + 1)} />}
        />
      </List.Section>
      <List.Section title="Standings">
        {board?.entries.length ? (
          board.entries.map((entry, index) => (
            <List.Item
              key={`${entry.displayName}:${entry.rank ?? index}`}
              title={entry.displayName}
              subtitle={entry.league}
              accessories={[
                ...(entry.rank != null ? [{ text: `#${entry.rank}` }] : []),
                ...(entry.score != null ? [{ text: `${entry.score}` }] : []),
              ]}
              icon={entry.isYou ? Icon.Star : Icon.Person}
            />
          ))
        ) : (
          <List.Item title={board?.emptyReason || "No standings yet"} />
        )}
      </List.Section>
      <List.EmptyView title="No standings yet" actions={<Refresh onRefresh={() => setNonce((value) => value + 1)} />} />
    </List>
  );
}

function Refresh({ onRefresh }: { onRefresh: () => void }) {
  return (
    <ActionPanel>
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={onRefresh} />
      <DisconnectAction onDone={onRefresh} />
    </ActionPanel>
  );
}

function rankTitle(board: Leaderboard | undefined): string {
  if (!board) return "Loading standing";
  if (board.emptyReason && board.rank == null) return board.emptyReason;
  if (board.rank != null) return `Rank ${board.rank}`;
  return "Rank unavailable";
}

function pointsAccessory(board: Leaderboard | undefined) {
  if (board?.pointsToNext == null) return [];
  return [{ text: `${board.pointsToNext} to next league`, tooltip: "Points to the next league" }];
}
