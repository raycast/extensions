import { Icon, List } from "@raycast/api";
import { ReportList, formatBytes, useReport } from "./report";

type Capacity = { used: number; total: number };
type Report = { disk: Capacity; freeDiskBytes: number; memory: Capacity; load: number[]; uptimeSeconds: number };

export default function Command() {
  const { data, ...state } = useReport<Report>(["status", "--json"]);
  return (
    <ReportList title="Disk Status" {...state} empty="No Status Available">
      {data && (
        <>
          <List.Section title="Startup Disk">
            <List.Item
              icon={Icon.HardDrive}
              title="Available"
              accessories={[{ text: formatBytes(data.freeDiskBytes) }]}
            />
            <List.Item icon={Icon.HardDrive} title="Used" accessories={[{ text: capacity(data.disk) }]} />
          </List.Section>
          <List.Section title="System">
            <List.Item icon={Icon.Gauge} title="Memory Used" accessories={[{ text: capacity(data.memory) }]} />
            <List.Item
              icon={Icon.Gauge}
              title="Load Average"
              subtitle="1 / 5 / 15 min"
              accessories={[{ text: data.load.map((value) => value.toFixed(2)).join(" / ") }]}
            />
            <List.Item icon={Icon.Clock} title="Uptime" accessories={[{ text: uptime(data.uptimeSeconds) }]} />
          </List.Section>
        </>
      )}
    </ReportList>
  );
}

function capacity(value: Capacity) {
  return `${formatBytes(value.used)} of ${formatBytes(value.total)}`;
}

function uptime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  return `${days ? `${days}d ` : ""}${hours}h ${minutes % 60}m`;
}
