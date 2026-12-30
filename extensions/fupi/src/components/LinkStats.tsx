import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { Count, FupiError, getStats, Link, linkPage } from "../api";

const PERIODS = [7, 30, 90, 365];

function table(title: string, rows: Count[]): string {
  if (rows.length === 0) return "";
  const lines = rows
    .slice(0, 10)
    .map((r) => `| ${r.value ?? "Unknown"} | ${r.count} |`);
  return `### ${title}\n\n| | People |\n| --- | ---: |\n${lines.join("\n")}\n`;
}

export default function LinkStats({ link }: { link: Link }) {
  const [days, setDays] = useState(30);
  const { data, isLoading, error } = usePromise(getStats, [link.id, days]);

  let markdown = "";
  if (error) {
    markdown =
      error instanceof FupiError && error.code === "plan_required"
        ? "**Click statistics are part of the paid plan.**\n\nThe total click count is still shown in Search Links."
        : `**Could not load the statistics.**\n\n${error.message}`;
  } else if (data) {
    const clicks = data.daily.reduce((n, d) => n + d.clicks, 0);
    const scans = data.daily.reduce((n, d) => n + d.scans, 0);
    const busiest = [...data.daily].sort(
      (a, b) => b.clicks + b.scans - (a.clicks + a.scans),
    )[0];
    markdown = [
      `# ${link.domain}/${link.key}`,
      `**${data.total}** people in the last ${data.days} days: ${clicks} clicks and ${scans} QR scans. ${data.bots} bots and link previews left out.`,
      busiest && busiest.clicks + busiest.scans > 0
        ? `Busiest day: ${busiest.day} (${busiest.clicks + busiest.scans}).`
        : "",
      table("Countries", data.countries),
      table("Devices", data.devices),
      table("Referrers", data.referrers),
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  return (
    <Detail
      navigationTitle={`Statistics for ${link.domain}/${link.key}`}
      isLoading={isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Period">
            {PERIODS.filter((d) => d !== days).map((d) => (
              <Action
                key={d}
                title={`Last ${d} Days`}
                icon={Icon.Calendar}
                onAction={() => setDays(d)}
              />
            ))}
          </ActionPanel.Section>
          <Action.OpenInBrowser
            title="Open Link in Fupi"
            url={linkPage(link)}
          />
        </ActionPanel>
      }
    />
  );
}
