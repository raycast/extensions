import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import type { IOType } from "../audio-device";
import { type CurrentDevice, getCurrentDevices } from "../current-devices";
import { getIcon } from "../device-icons";
import { getTransportTypeLabel } from "../device-labels";

const COMMANDS: Record<IOType, { name: string; title: string; label: string }> = {
  input: { name: "set-input-device", title: "Set Input Device", label: "Input" },
  output: { name: "set-output-device", title: "Set Output Device", label: "Output" },
};

function openPicker(ioType: IOType) {
  return launchCommand({ name: COMMANDS[ioType].name, type: LaunchType.UserInitiated });
}

function volumeAccessories({ volume, muted }: CurrentDevice): Widget.Accessory[] {
  if (muted) return [{ text: { value: "Muted", color: Color.Red } }];
  if (volume == null) return [];
  return [{ text: `${Math.round(volume * 100)}%`, tooltip: "Volume" }];
}

function DeviceItem({ ioType, current }: { ioType: IOType; current: CurrentDevice }) {
  const { label, title } = COMMANDS[ioType];
  const transport = getTransportTypeLabel(current.device);
  const icon = getIcon(current.device, false, ioType);
  return (
    <Widget.List.Item
      id={ioType}
      title={current.device.name}
      icon={{ value: icon, tooltip: transport ? `${label} · ${transport}` : label }}
      accessories={volumeAccessories(current)}
      actions={
        <ActionPanel>
          <Action
            title={title}
            icon={ioType === "input" ? Icon.Microphone : Icon.SpeakerOn}
            onAction={() => openPicker(ioType)}
          />
        </ActionPanel>
      }
    />
  );
}

export default function CurrentDevices() {
  const { data, isLoading, error, revalidate } = useCachedPromise(getCurrentDevices, [], {
    // Widgets can't show a toast on their own, so the empty state shows the error instead.
    onError: () => {},
  });

  // While the card is visible, follow device switches such as plugging in headphones.
  useEffect(() => {
    const timer = setInterval(revalidate, 5000);
    return () => clearInterval(timer);
  }, [revalidate]);

  return (
    // Rows fit three items even on the smallest card, so input and output both show without paging.
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action title="Set Output Device" icon={Icon.SpeakerOn} onAction={() => openPicker("output")} />
          <Action title="Set Input Device" icon={Icon.Microphone} onAction={() => openPicker("input")} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {/* After a failed refresh, the last devices stay visible; the error shows only when there are none. */}
      {error ? (
        <Widget.EmptyState title="Couldn't read audio devices" subtitle={error.message} />
      ) : (
        <Widget.EmptyState title="No audio devices" subtitle="Connect a speaker or microphone" />
      )}
      {data?.input && <DeviceItem ioType="input" current={data.input} />}
      {data?.output && <DeviceItem ioType="output" current={data.output} />}
    </Widget.List>
  );
}
