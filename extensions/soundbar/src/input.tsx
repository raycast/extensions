import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { Unavailable } from "./lib/components";
import { changer, useSoundBar } from "./lib/live";
import { connectionText, levelAccessory, micColor } from "./lib/look";
import { Devices, InputDevice, Status } from "./lib/types";

/** The Mac's microphone: choose one, or mute it in every app. */
export default function InputCommand() {
  const { data, error, hasAnswered, revalidate } = useSoundBar<Devices>(["devices"], 3_000);
  const { data: status, revalidate: again } = useSoundBar<Status>(["status"], 3_000);
  const muted = status?.input.muted ?? false;
  const run = changer(() => {
    revalidate();
    again();
  });

  if (error && !data) {
    return (
      <List isLoading={!hasAnswered}>
        <Unavailable error={error} />
      </List>
    );
  }

  const mute = (
    <Action
      title={muted ? "Unmute the Microphone" : "Mute the Microphone"}
      icon={muted ? Icon.Microphone : Icon.MicrophoneDisabled}
      shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
      onAction={() => run(["mic", muted ? "unmute" : "mute"], "Couldn't change the microphone")}
    />
  );
  const inputs = data?.inputs ?? [];

  const item = (device: InputDevice) => {
    const inUse = device.is_mac_input;
    return (
      <List.Item
        key={device.name}
        id={device.name}
        title={device.name}
        subtitle={connectionText(device.connection)}
        icon={
          inUse && muted
            ? { source: Icon.MicrophoneDisabled, tintColor: Color.Red }
            : { source: Icon.Microphone, tintColor: inUse ? micColor() : Color.SecondaryText }
        }
        accessories={
          inUse
            ? [
                muted
                  ? {
                      icon: { source: Icon.MicrophoneDisabled, tintColor: Color.Red },
                      text: { value: "Muted", color: Color.Red },
                    }
                  : levelAccessory(status?.input.volume_percent, false, {
                      color: micColor(),
                      tooltip: "Input level",
                    }),
              ]
            : []
        }
        actions={
          <ActionPanel>
            {inUse ? (
              mute
            ) : (
              <>
                <Action
                  title="Use This Microphone"
                  icon={Icon.Microphone}
                  onAction={() => run(["input", device.name], `Couldn't switch to ${device.name}`)}
                />
                {mute}
              </>
            )}
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List isLoading={!hasAnswered && !data} searchBarPlaceholder="Search microphones">
      <List.Section title="In Use">{inputs.filter((device) => device.is_mac_input).map(item)}</List.Section>
      <List.Section title="Other Microphones">{inputs.filter((device) => !device.is_mac_input).map(item)}</List.Section>
    </List>
  );
}
