import {
  Action,
  ActionPanel,
  Color,
  Detail,
  environment,
  getPreferenceValues,
  Icon,
  Keyboard,
  openExtensionPreferences,
} from "@raycast/api";
import { escapeMarkdown } from "./markdown";
import { getPrinterStatus } from "./printer-status";
import type { PrinterStats } from "./snmp-client";
import { formatPercent, getGaugesImage, getSupplyGauges } from "./supply-gauges";
import { formatReadingTime, usePrinterReading } from "./use-printer-reading";

const formatPageCount = (count: string, total?: string | null): string => {
  const pages = Number(count);
  if (!Number.isFinite(pages)) return count;
  const share = total ? Math.round((pages / Number(total)) * 100) : NaN;
  return share <= 100 ? `${pages.toLocaleString()} (${share}%)` : pages.toLocaleString();
};

const getMarkdown = (stats: PrinterStats, title: string): string => {
  const gauges = getSupplyGauges(stats);
  const summary = gauges.map((gauge) => `${gauge.title} ${formatPercent(gauge.percent)}`).join(", ");
  return [
    `# ${escapeMarkdown(title)}`,
    ...stats.displayMessages.map(({ message }) => escapeMarkdown(message)),
    `![${summary}](${getGaugesImage(gauges, environment.appearance)})`,
  ].join("\n\n");
};

export default function Command() {
  const { printerIp } = getPreferenceValues<Preferences>();
  const { data, error, isLoading, revalidate } = usePrinterReading();
  const stats = data?.stats;

  const status = error
    ? { label: "Printer Unreachable", icon: Icon.WifiDisabled, tintColor: Color.Red }
    : stats && getPrinterStatus(stats);

  let markdown = "";
  if (stats && status) {
    markdown = getMarkdown(stats, status.label);
  } else if (error) {
    markdown = "# Printer Unreachable\n\nCheck that the printer is on and that its IP address is correct.";
  } else if (isLoading) {
    markdown = "# Reading Printer…";
  }

  const pageCounts = stats
    ? [
        { title: "Total Pages", value: stats.pageCount, text: stats.pageCount && formatPageCount(stats.pageCount) },
        {
          title: "Black & White",
          value: stats.blackPageCount,
          text: stats.blackPageCount && formatPageCount(stats.blackPageCount, stats.pageCount),
        },
        {
          title: "Color",
          value: stats.colorPageCount,
          text: stats.colorPageCount && formatPageCount(stats.colorPageCount, stats.pageCount),
        },
      ]
    : [];
  const deviceDetails = [
    { title: "Model", value: stats?.modelName },
    { title: "Network Name", value: stats?.printerName },
    { title: "IP Address", value: printerIp },
    { title: "Serial Number", value: stats?.serialNumber },
    { title: "Uptime", value: stats?.uptime },
  ];
  const copyItems = [
    ...deviceDetails,
    { title: "Status", value: stats && status?.label },
    { title: "Display Message", value: stats?.displayMessages.map(({ message }) => message).join("\n") },
    ...(stats ? getSupplyGauges(stats) : []).map(({ title, percent }) => ({
      title: `${title} Level`,
      value: percent === null ? null : formatPercent(percent),
    })),
    ...pageCounts,
  ];

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        stats &&
        status && (
          <Detail.Metadata>
            <Detail.Metadata.TagList title="Status">
              <Detail.Metadata.TagList.Item text={status.label} icon={status.icon} color={status.tintColor} />
            </Detail.Metadata.TagList>
            {stats.alerts.length > 0 && (
              <Detail.Metadata.TagList title="Alerts">
                {stats.alerts.map((alert) => (
                  <Detail.Metadata.TagList.Item key={alert} text={alert} color={Color.Orange} />
                ))}
              </Detail.Metadata.TagList>
            )}
            <Detail.Metadata.Label title="Last Read" text={formatReadingTime(data.fetchedAt)} />
            <Detail.Metadata.Separator />
            {pageCounts.map(
              ({ title, text }) => text && <Detail.Metadata.Label key={title} title={title} text={text} />,
            )}
            <Detail.Metadata.Separator />
            {deviceDetails.map(
              ({ title, value }) => value && <Detail.Metadata.Label key={title} title={title} text={value} />,
            )}
          </Detail.Metadata>
        )
      }
      actions={
        <ActionPanel>
          <Action
            title="Refresh"
            icon={Icon.RotateClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          <ActionPanel.Section title="Copy">
            {copyItems.map(
              ({ title, value }) =>
                value && <Action.CopyToClipboard key={title} title={`Copy ${title}`} content={value} />,
            )}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
