import { Color, Icon, MenuBarExtra } from "@raycast/api";
import { speed, stateLabel } from "./metrics";
import { commands, launch, useConnection } from "./status";

export default function FreeboxStatus() {
  const { data, error, isLoading, revalidate } = useConnection();
  const status = error ? error.message : data ? stateLabel(data.state) : "Loading…";
  const online = !error && data?.state === "up";
  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={{
        source: Icon.Globe,
        tintColor: online ? Color.Green : error || data?.state === "down" ? Color.Red : Color.Orange,
      }}
      title={online ? `↓${speed(data.rate_down)} ↑${speed(data.rate_up)}` : error ? "Freebox" : status}
      tooltip={online ? "Freebox • Download and upload in Mbit/s" : status}
    >
      <MenuBarExtra.Item title={status} />
      {online && <MenuBarExtra.Item title={`↓ ${speed(data.rate_down)} Mbit/s   ↑ ${speed(data.rate_up)} Mbit/s`} />}
      <MenuBarExtra.Item title="Refresh" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Connection Details" icon={Icon.Globe} onAction={() => launch("connection-details")} />
        {commands.map(({ title, name, icon }) => (
          <MenuBarExtra.Item key={name} title={title} icon={icon} onAction={() => launch(name)} />
        ))}
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
