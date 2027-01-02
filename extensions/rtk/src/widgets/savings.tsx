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
  outputChange,
  periods,
  selectPeriod,
  tokenCount,
} from "../stats";

export default function SavingsWidget() {
  const { data, error, isLoading, revalidate } = usePromise(getReport, [], {
    onError: () => undefined,
  });
  const period = defaultPeriod();
  const total = data && !error ? selectPeriod(data, period).total : undefined;
  const change = total && outputChange(total);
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
      {total && change && total.commands > 0 ? (
        <>
          <Widget.Stats.Item
            title={"Tokens Saved · " + label}
            value={compact.format(total.saved)}
            tooltip={
              tokenCount(total.saved) +
              " saved (estimate) across " +
              exact.format(total.commands) +
              (total.commands === 1 ? " command · UTC" : " commands · UTC")
            }
          />
          <Widget.Stats.Item
            title={change.increased ? "Increase" : "Reduction"}
            value={change.value}
            fraction={change.fraction}
            color={change.increased ? Color.Orange : Color.Green}
            tooltip={
              tokenCount(total.input) +
              " before → " +
              tokenCount(total.output) +
              " after"
            }
          />
        </>
      ) : null}
    </Widget.Stats>
  );
}
