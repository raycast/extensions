import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { request } from "./client";
import { chart, Sample, speed, stateLabel, SystemInfo, temperatures, uptime } from "./metrics";
import { commands, launch, useConnection } from "./status";

async function getHistory() {
  const end = Math.floor(Date.now() / 1000);
  // Freebox OS allows GET without the settings permission required by POST.
  const query = new URLSearchParams({
    db: "net",
    date_start: String(end - 86400),
    date_end: String(end),
  });
  const result = await request<{ data: Sample[] }>(`/rrd/?${query}`);
  if (!Array.isArray(result?.data)) throw new Error("Unexpected traffic history response from Freebox OS.");
  const { data } = result;
  return [
    "## Traffic over 24 hours",
    "### Download",
    chart(data, end, "rate_down"),
    "### Upload",
    chart(data, end, "rate_up"),
    "Hourly peaks from oldest to newest. Each graph has its own scale. A dot marks missing data.",
  ].join("\n\n");
}

export default function ConnectionDetails() {
  const { data, error, isLoading, revalidate } = useConnection();
  const system = usePromise(() => request<SystemInfo>("/system/"), [], { onError: () => undefined });
  const history = usePromise(getHistory, [], { onError: () => undefined });

  useEffect(() => {
    if (error || isLoading) return;
    const timer = setTimeout(() => void revalidate(), 5000);
    return () => clearTimeout(timer);
  }, [error, isLoading, revalidate]);

  function refresh() {
    void revalidate();
    void system.revalidate();
    void history.revalidate();
  }

  const info = system.error ? undefined : system.data;
  const sensors = info ? temperatures(info) : [];
  const traffic = history.error
    ? `## Traffic history unavailable\n\n${history.error.message}\n\nPress ⌘R to try again.`
    : history.data;
  return (
    <Detail
      isLoading={(!data && isLoading) || system.isLoading || history.isLoading}
      markdown={error ? `## Connection unavailable\n\n${error.message}\n\n${traffic ?? ""}` : traffic}
      metadata={
        <Detail.Metadata>
          {data && !error && (
            <>
              <Detail.Metadata.Label title="Internet" text={stateLabel(data.state)} icon={Icon.Globe} />
              {data.media && <Detail.Metadata.Label title="Access" text={data.media.toUpperCase()} />}
              <Detail.Metadata.Label
                title="Download"
                text={`${speed(data.rate_down)} Mbit/s`}
                icon={Icon.ArrowDownCircle}
              />
              <Detail.Metadata.Label title="Upload" text={`${speed(data.rate_up)} Mbit/s`} icon={Icon.ArrowUpCircle} />
              <Detail.Metadata.Separator />
            </>
          )}
          {info && (
            <>
              <Detail.Metadata.Label title="Firmware" text={info.firmware_version ?? "Unavailable"} />
              <Detail.Metadata.Label title="Uptime" text={uptime(info)} />
              <Detail.Metadata.Separator />
              {sensors.map(({ name, value }, i) => (
                <Detail.Metadata.Label key={i} title={name} text={`${value} °C`} />
              ))}
              {!sensors.length && <Detail.Metadata.Label title="Temperature" text="Unavailable" />}
            </>
          )}
          {system.error && <Detail.Metadata.Label title="Server" text={system.error.message} />}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={refresh}
          />
          {commands.map(({ title, name, icon }) => (
            <Action key={name} title={title} icon={icon} onAction={() => launch(name)} />
          ))}
        </ActionPanel>
      }
    />
  );
}
