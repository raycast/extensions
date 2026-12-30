import { Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { ReportActions } from "./actions";
import { defaultPeriod, getReport } from "./rtk";
import {
  compact,
  exact,
  outputChange,
  periods,
  selectPeriod,
  tokenCount,
  type Period,
  type Totals,
} from "./stats";

function SavingsRow({
  title,
  totals,
  id,
  overall,
  refresh,
}: {
  title: string;
  totals: Totals;
  id: string;
  overall?: boolean;
  refresh: () => void;
}) {
  const { commands, input, output, saved } = totals;
  const change = outputChange(totals);
  const number = exact.format;
  return (
    <List.Item
      id={id}
      icon={
        overall
          ? { source: Icon.BarChart, tintColor: Color.Green }
          : Icon.Calendar
      }
      title={title}
      accessories={[
        {
          text: {
            value: compact.format(saved),
            color: saved > 0 ? Color.Green : Color.SecondaryText,
          },
          tooltip: tokenCount(saved) + " saved (estimate)",
        },
      ]}
      detail={
        <List.Item.Detail
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.Label
                title="RTK Estimated Savings"
                text={tokenCount(saved)}
              />
              <List.Item.Detail.Metadata.Label
                title={
                  change.increased ? "Output Increase" : "Output Reduction"
                }
                text={{
                  value: change.value,
                  color: change.increased ? Color.Orange : Color.PrimaryText,
                }}
              />
              {saved !== input - output && (
                <List.Item.Detail.Metadata.Label
                  title={
                    change.increased ? "Net Tokens Added" : "Net Tokens Saved"
                  }
                  text={number(Math.abs(input - output))}
                />
              )}
              <List.Item.Detail.Metadata.Separator />
              <List.Item.Detail.Metadata.Label
                title="Commands"
                text={number(commands)}
              />
              <List.Item.Detail.Metadata.Label
                title="Before RTK"
                text={tokenCount(input)}
              />
              <List.Item.Detail.Metadata.Label
                title="After RTK"
                text={tokenCount(output)}
              />
              <List.Item.Detail.Metadata.Separator />
              <List.Item.Detail.Metadata.Label title="Time Zone" text="UTC" />
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={<ReportActions refresh={refresh} />}
    />
  );
}

export default function TokenSavings() {
  const [period, setPeriod] = useState<Period>(defaultPeriod);
  const { data, isLoading, error, revalidate } = usePromise(getReport, [], {
    onError: () => undefined,
  });
  const result = data && !error ? selectPeriod(data, period) : undefined;
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={Boolean(result?.days.length)}
      searchBarPlaceholder="Find a day by date…"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Period in UTC"
          value={period}
          onChange={(v) => setPeriod(v as Period)}
        >
          {Object.entries(periods).map(([v, title]) => (
            <List.Dropdown.Item key={v} value={v} title={title} />
          ))}
        </List.Dropdown>
      }
    >
      {result?.days.length ? (
        <>
          <List.Section title="Tokens Saved">
            <SavingsRow
              title={periods[period]}
              totals={result.total}
              id="summary"
              overall
              refresh={revalidate}
            />
          </List.Section>
          <List.Section title="Daily Breakdown" subtitle="UTC">
            {result.days.map((day) => (
              <SavingsRow
                key={day.date}
                id={day.date}
                title={day.date}
                totals={day}
                refresh={revalidate}
              />
            ))}
          </List.Section>
        </>
      ) : (
        !isLoading && (
          <List.EmptyView
            icon={error ? Icon.ExclamationMark : Icon.BarChart}
            title={error ? "RTK Unavailable" : "No Commands in This Period"}
            description={
              error?.message ??
              "Choose a longer period or run a command such as rtk ls in Terminal."
            }
            actions={<ReportActions refresh={revalidate} setup={!!error} />}
          />
        )
      )}
    </List>
  );
}
