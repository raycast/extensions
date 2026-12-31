import { Action, ActionPanel, Detail, environment } from "@raycast/api";
import { renderChart } from "./lib/chart";
import { formatMoney, formatPercent } from "./lib/format";
import { YieldInput, annualYield, buildSchedule } from "./lib/yield";

export function YieldResult({ input }: { input: YieldInput }) {
  const schedule = buildSchedule(input);
  const { balance, interest } = schedule[schedule.length - 1];

  const markdown = [
    `# ${formatMoney(balance)}`,
    `+${formatMoney(interest)} interest · ${formatPercent(annualYield(input))} APY`,
    renderChart(schedule, environment.appearance),
  ].join("\n\n");

  return (
    <Detail
      navigationTitle="Growth"
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Balance" content={balance.toFixed(2)} />
          <Action.CopyToClipboard title="Copy Interest" content={interest.toFixed(2)} />
        </ActionPanel>
      }
    />
  );
}
