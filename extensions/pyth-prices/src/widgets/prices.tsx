import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useState } from "react";
import { EditApiKey, OpenCommand } from "../actions";
import { LiveCharts } from "../LiveCharts";
import { TimeframeSchema } from "../timeframe";
import { useWatchlists } from "../useWatchlists";
import { activateList } from "../watchlistStore";

export default function Prices() {
  const { lists, error, save } = useWatchlists();
  const [stored, setTimeframe] = useCachedState<string>(
    "chart-timeframe",
    "1m",
  );
  const timeframe = TimeframeSchema.catch("1m").parse(stored);
  const [attempt, setAttempt] = useState(0);
  const [switchFailed, setSwitchFailed] = useState(false);

  async function show(name: string) {
    try {
      await save((saved) => activateList(saved, name));
      setSwitchFailed(false);
    } catch {
      // Widgets have no toasts, so the card says it.
      setSwitchFailed(true);
    }
  }

  const actions = (
    <>
      <OpenCommand
        icon={Icon.LineChart}
        name="live-prices"
        title="View Live Prices"
      />
      <OpenCommand
        icon={Icon.Pencil}
        name="watchlists"
        title="Manage Watchlists"
      />
      <ActionPanel.Submenu icon={Icon.LineChart} title="Chart Timeframe…">
        {TimeframeSchema.options.map((option) => (
          <Action
            icon={option === timeframe ? Icon.CheckCircle : Icon.LineChart}
            key={option}
            onAction={() => setTimeframe(option)}
            title={option}
          />
        ))}
      </ActionPanel.Submenu>
      {lists && lists.length > 1 && (
        <ActionPanel.Submenu icon={Icon.Eye} title="Switch Watchlist…">
          {lists.map((list) => (
            <Action
              icon={list === lists[0] ? Icon.CheckCircle : Icon.LineChart}
              key={list.name}
              onAction={() => show(list.name)}
              title={list.name}
            />
          ))}
        </ActionPanel.Submenu>
      )}
      <Action
        icon={Icon.ArrowClockwise}
        onAction={() => {
          setSwitchFailed(false);
          setAttempt((current) => current + 1);
        }}
        title="Reconnect"
      />
      <EditApiKey />
    </>
  );

  return lists && !switchFailed ? (
    <LiveCharts
      actions={actions}
      attempt={attempt}
      timeframe={timeframe}
      watchlist={lists[0]}
    />
  ) : (
    <Widget.Charts
      actions={<ActionPanel>{actions}</ActionPanel>}
      isLoading={!error && !switchFailed}
    >
      <Widget.EmptyState
        subtitle={
          switchFailed
            ? "Switch again, or reconnect to go back"
            : "Open Manage Watchlists"
        }
        title={
          switchFailed
            ? "Couldn’t switch watchlist"
            : "Couldn’t load watchlists"
        }
      />
    </Widget.Charts>
  );
}
