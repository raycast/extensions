import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { useState } from "react";
import { getReport, reportTable } from "./report";
import { useClocky } from "./use-clocky";
import { formatDelta, msToClock } from "./utils";

export default function Command() {
  const { data, error } = useClocky();
  const [period, setPeriod] = useState("month");
  const [selected, setSelected] = useState<Date>();
  if (!data || error)
    return (
      <List searchBarPlaceholder="Filter report items" isLoading={!error}>
        <List.EmptyView title={error ?? "Loading…"} />
      </List>
    );
  const yearly = period === "year";
  const reference = selected ?? data.now;
  const { from, until, days, months, totals, overtime } = getReport(data, reference, yearly);
  const move = (offset: number) =>
    new Date(reference.getFullYear() + (yearly ? offset : 0), yearly ? 0 : reference.getMonth() + offset, 1);
  const next = move(1);
  const title = yearly
    ? String(reference.getFullYear())
    : reference.toLocaleDateString([], { year: "numeric", month: "long" });
  const navigation = (
    <ActionPanel.Section>
      <Action
        title={yearly ? "Previous Year" : "Previous Month"}
        icon={Icon.ArrowLeft}
        shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }}
        onAction={() => setSelected(move(-1))}
      />
      {next <= data.now && (
        <Action
          title={yearly ? "Next Year" : "Next Month"}
          icon={Icon.ArrowRight}
          shortcut={{ modifiers: ["cmd"], key: "arrowRight" }}
          onAction={() => setSelected(next)}
        />
      )}
      <Action title="Go to Current Period" icon={Icon.Calendar} onAction={() => setSelected(undefined)} />
      <Action.CopyToClipboard title="Copy Daily Report for Spreadsheet" content={reportTable(days)} />
    </ActionPanel.Section>
  );
  const accountDetails = overtime
    ? [
        `## Overtime from ${overtime.from}`,
        `Opening **${formatDelta(overtime.opening)}** · Work **${formatDelta(overtime.earned)}**`,
        `Payouts **${formatDelta(overtime.payouts)}** · Corrections **${formatDelta(overtime.corrections)}**`,
        `Closing **${formatDelta(overtime.closing)}**`,
      ]
    : [];
  const details = [
    `# ${title}`,
    `${from} – ${until} · ${totals.worked} days worked`,
    `Net **${msToClock(totals.net)}** · Breaks **${msToClock(totals.breaks)}**`,
    `Target **${msToClock(totals.targetMs)}** · Work credit **${formatDelta(totals.credit)}**`,
    "Totals cover the dates above. Today's remaining hours are pending until midnight unless marked as time off in lieu.",
    "## Absences",
    `Vacation **${totals.vacation}** · Sick days **${totals.sick}** · Public holidays **${totals.holidays}**`,
    `Time off in lieu **${msToClock(totals.timeOff)}**`,
    ...accountDetails,
  ].join("\n\n");
  const actions = (
    <ActionPanel>
      <Action.Push title="Show Summary" target={<Detail markdown={details} />} />
      {navigation}
    </ActionPanel>
  );
  return (
    <List
      searchBarPlaceholder="Filter report items"
      searchBarAccessory={
        <List.Dropdown tooltip="Period" value={period} onChange={setPeriod}>
          <List.Dropdown.Item value="month" title="Monthly" />
          <List.Dropdown.Item value="year" title="Yearly" />
        </List.Dropdown>
      }
    >
      {!days.length ? (
        <List.Item title={title} subtitle="Before tracking started" actions={<ActionPanel>{navigation}</ActionPanel>} />
      ) : (
        <List.Section title={title} subtitle={`${from} – ${until}`}>
          <List.Item
            title="Net work"
            subtitle={`${totals.worked} days · ${msToClock(totals.breaks)} breaks`}
            icon={Icon.Clock}
            accessories={[{ text: msToClock(totals.net) }]}
            actions={actions}
          />
          <List.Item
            title="Work credit"
            subtitle={`Target ${msToClock(totals.targetMs)}`}
            accessories={[{ text: formatDelta(totals.credit) }]}
            actions={actions}
          />
          {overtime && (
            <List.Item
              title="Overtime balance"
              subtitle={`Opening ${formatDelta(overtime.opening)} on ${overtime.from}`}
              accessories={[{ text: formatDelta(overtime.closing) }]}
              actions={actions}
            />
          )}
          <List.Item
            title="Absences"
            subtitle={`${totals.vacation} vacation · ${totals.sick} sick · ${totals.holidays} holidays`}
            accessories={[{ text: `${msToClock(totals.timeOff)} in lieu` }]}
            actions={actions}
          />
        </List.Section>
      )}
      <List.Section title={yearly ? "Months" : "Days"} subtitle="Net · Target · Work credit">
        {(yearly ? months : days).map((row) => (
          <List.Item
            key={row.key}
            title={row.key}
            subtitle={"leave" in row ? (row.holiday ?? row.leave) : undefined}
            accessories={[
              { text: msToClock(row.net) },
              { text: msToClock(row.targetMs) },
              { text: formatDelta(row.credit) },
            ]}
            actions={
              yearly ? (
                <ActionPanel>
                  <Action
                    title="Show Month"
                    onAction={() => {
                      setSelected(new Date(row.key + "-01T00:00:00"));
                      setPeriod("month");
                    }}
                  />
                  {navigation}
                </ActionPanel>
              ) : (
                actions
              )
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
