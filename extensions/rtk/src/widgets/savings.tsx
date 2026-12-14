import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Widget,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { showCommand } from "../launch";
import { defaultPeriod, getReport } from "../rtk";
import {
  compact,
  exact,
  percent,
  periods,
  ratio,
  selectPeriod,
} from "../stats";

export default function SavingsWidget() {
  const { data, error, isLoading, revalidate } = usePromise(getReport, [], {
    onError: () => undefined,
  });
  const period = defaultPeriod();
  const total = data && !error ? selectPeriod(data, period).total : undefined;
  const label = {
    "1": "Today",
    "7": "7d",
    "30": "30d",
    all: "All Time",
  }[period];

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="View Token Savings"
            icon={Icon.BarChart}
            onAction={() => showCommand("token-savings")}
          />
          <Action
            title="View Command History"
            icon={Icon.Clock}
            onAction={() => showCommand("command-history")}
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
          />
          <Action
            title="Configure RTK"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "RTK Unavailable" : "No RTK Commands"}
        subtitle={
          error ? "Open Token Savings for setup." : periods[period] + " · UTC"
        }
      />
      {total && total.commands > 0 ? (
        <>
          <Widget.Stats.Item
            title={"Tokens Saved · " + label}
            value={compact.format(total.saved)}
            tooltip={
              exact.format(total.saved) +
              " estimated tokens saved across " +
              exact.format(total.commands) +
              " commands · UTC"
            }
          />
          <Widget.Stats.Item
            title="Reduction"
            value={percent(total)}
            fraction={ratio(total)}
            color={Color.Green}
            tooltip={
              exact.format(total.input) +
              " input tokens → " +
              exact.format(total.output) +
              " output tokens"
            }
          />
        </>
      ) : null}
    </Widget.Stats>
  );
}
