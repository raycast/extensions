import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useSoundBar } from "../lib/live";
import { batteryColor, batteryText, connectionText, deviceIcon, mutedColor, percent, tint } from "../lib/look";
import { Devices, OutputDevice, Status } from "../lib/types";
import { RetryAction, actor, emptyFor, show } from "../lib/widget";

/** Every output device, the one the Mac plays on first, each a click from being the output. */
export default function OutputDevicesWidget() {
  const { data, error, isLoading, revalidate } = useSoundBar<Devices>(["devices"], 5_000);
  const {
    data: status,
    isLoading: statusLoading,
    isStale: statusStale,
    revalidate: again,
  } = useSoundBar<Status>(["status"], 5_000);
  const both = () => {
    revalidate();
    again();
  };
  const act = actor(both);
  const empty = (!data && emptyFor(error)) || {
    title: "No output devices",
    subtitle: "SoundBar found nothing to play on",
  };
  // An old status would mark the wrong device; without a current one, the device the devices
  // reading marks as the Mac's output stands in.
  const now = statusStale ? undefined : status;
  const playingOn = now?.output.devices.length ? now.output.devices : now?.output.device ? [now.output.device] : [];
  const isOn = (device: OutputDevice) =>
    playingOn.includes(device.name) || (playingOn.length === 0 && device.is_mac_output);
  const outputs = (data?.outputs ?? []).filter((device) => device.connection !== "group");
  const sorted = [...outputs.filter(isOn), ...outputs.filter((device) => !isOn(device))].slice(0, 12);
  return (
    <Widget.List
      isLoading={isLoading || statusLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action title="Switch Output Device" icon={Icon.Headphones} onAction={show("output")} />
          <RetryAction onRetry={both} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {sorted.map((device) => {
        const on = isOn(device);
        const battery = batteryText(device);
        const accessories: Widget.Accessory[] = [];
        if (battery)
          accessories.push({
            icon: { source: Icon.Battery, tintColor: batteryColor(device) },
            text: { value: battery, color: batteryColor(device) },
            tooltip: "Battery",
          });
        if (on)
          accessories.push(
            device.muted
              ? { text: { value: "Muted", color: mutedColor() } }
              : { text: { value: percent(device.volume_percent), color: tint() }, tooltip: "Playing here" },
          );
        return (
          <Widget.List.Item
            key={device.name}
            id={device.name}
            title={device.name}
            subtitle={on ? { value: "Playing here", color: tint() } : connectionText(device.connection)}
            icon={{
              value: deviceIcon(device, on),
              tooltip: connectionText(device.connection) ?? device.name,
            }}
            accessories={accessories.length ? accessories : [{ text: { value: "", color: Color.SecondaryText } }]}
            actions={
              <ActionPanel>
                <Action
                  title={`Play on ${device.name}`}
                  icon={Icon.SpeakerHigh}
                  onAction={() => act(["output", device.name])}
                />
                <Action title="Switch Output Device" icon={Icon.Headphones} onAction={show("output")} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
