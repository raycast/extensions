import { Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { ReportActions } from "./actions";
import { defaultPeriod, getReport } from "./rtk";
import {
  compact,
  exact,
  percent,
  periods,
  selectPeriod,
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
          tooltip: number(saved) + " estimated tokens saved",
        },
      ]}
      detail={
        <List.Item.Detail
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.Label
                title="Estimated Savings"
                text={{ value: number(saved) + " tokens", color: Color.Green }}
              />
              <List.Item.Detail.Metadata.Label
                title="Output Reduction"
                text={percent(totals)}
              />
              <List.Item.Detail.Metadata.Separator />
              <List.Item.Detail.Metadata.Label
                title="Commands"
                text={number(commands)}
              />
              <List.Item.Detail.Metadata.Label
                title="Before RTK"
                text={number(input) + " tokens"}
              />
              <List.Item.Detail.Metadata.Label
                title="After RTK"
                text={number(output) + " tokens"}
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
