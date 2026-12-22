import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { Unavailable } from "./lib/components";
import { changer, useSoundBar } from "./lib/live";
import { batteryColor, batteryText, connectionText, deviceIcon, levelAccessory, tint } from "./lib/look";
import { openMixer } from "./lib/soundbar";
import { Devices, OutputDevice, Status } from "./lib/types";

/** Where the Mac plays: one device, or several at once, each with its volume and its battery. */
export default function OutputCommand() {
  const { data, error, isLoading, revalidate } = useSoundBar<Devices>(["devices"], 3_000);
  const { data: status, revalidate: again } = useSoundBar<Status>(["status"], 3_000);
  const run = changer(() => {
    revalidate();
    again();
  }, "Switching…");

  if (error && !data) {
    return (
      <List isLoading={isLoading}>
        <Unavailable error={error} />
      </List>
    );
  }

  // The devices the Mac plays on now: the members of a group made by ticking, or the one device.
  const playingOn = status?.output.devices.length
    ? status.output.devices
    : status?.output.device
      ? [status.output.device]
      : [];
  const outputs = (data?.outputs ?? []).filter((device) => device.connection !== "group");
  const isOn = (device: OutputDevice) =>
    playingOn.includes(device.name) || (playingOn.length === 0 && device.is_mac_output);
  // Adding or taking off a device needs every device the Mac plays on now, which only status
  // gives: without it, Also Play Here would replace the output instead of adding to it.
  const knowsOutputs = status !== undefined;

  const item = (device: OutputDevice) => {
    const on = isOn(device);
    const battery = batteryText(device);
    const accessories: List.Item.Accessory[] = [];
    if (battery)
      accessories.push({
        icon: { source: Icon.Battery, tintColor: batteryColor(device) },
        text: { value: battery, color: batteryColor(device) },
        tooltip: "Battery",
      });
    if (device.volume_percent !== null || device.muted)
      accessories.push(
        levelAccessory(device.volume_percent, device.muted, { color: on ? tint() : Color.SecondaryText }),
      );
    return (
      <List.Item
        key={device.name}
        id={device.name}
        title={device.name}
        subtitle={connectionText(device.connection)}
        icon={deviceIcon(device, on)}
        accessories={accessories}
        actions={
          <ActionPanel>
            <ActionPanel.Section title={device.name}>
              <Action
                title={on && playingOn.length < 2 ? "Playing Here" : "Play Here"}
                icon={Icon.SpeakerHigh}
                onAction={() => run(["output", device.name], `Couldn't switch to ${device.name}`)}
              />
              {knowsOutputs && !on && (
                <Action
                  title="Also Play Here"
                  icon={Icon.Plus}
                  shortcut={{ modifiers: ["cmd"], key: "return" }}
                  onAction={() => run(["output", [...playingOn, device.name].join(",")], `Couldn't add ${device.name}`)}
                />
              )}
              {knowsOutputs && on && playingOn.length > 1 && (
                <Action
                  title="Stop Playing Here"
                  icon={Icon.Minus}
                  shortcut={{ modifiers: ["cmd"], key: "backspace" }}
                  onAction={() =>
                    run(
                      ["output", playingOn.filter((name) => name !== device.name).join(",")],
                      `Couldn't take ${device.name} off`,
                    )
                  }
                />
              )}
            </ActionPanel.Section>
            <ActionPanel.Section>
              <Action title="Open SoundBar" icon={Icon.AppWindow} onAction={openMixer} />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List isLoading={isLoading && !data} searchBarPlaceholder="Search output devices">
      <List.Section
        title="Playing Here"
        subtitle={playingOn.length > 1 ? `${playingOn.length} devices at once` : undefined}
      >
        {outputs.filter(isOn).map(item)}
      </List.Section>
      <List.Section title="Other Devices">{outputs.filter((device) => !isOn(device)).map(item)}</List.Section>
    </List>
  );
}
