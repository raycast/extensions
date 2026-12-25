import { hasHost, ReceiverSetup } from "./lib/setup";
import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  openExtensionPreferences,
  Keyboard,
} from "@raycast/api";
import { DENON_COMMANDS as commands, inputLabel } from "./lib/format";
import { CONTROL_TITLES, getMenuBarInputActions } from "./lib/menu-bar-actions";
import { useSleepTimer } from "./lib/use-sleep-timer";
import { useReceiver } from "./lib/use-receiver";
import { InputPicker } from "./set-input";
import { SleepTimerPicker } from "./set-sleep-timer";
import { RemoteVolumePicker, useVolumeStore } from "./components/volume-picker";

export default function Command() {
  if (!hasHost()) return <ReceiverSetup />;
  return <Remote />;
}

function Remote() {
  const receiver = useReceiver();
  const volumeStore = useVolumeStore(receiver);
  const { status, favorites, loading, error, limit, refresh, run } = receiver;
  const timer = useSleepTimer(status);
  const on = status?.power === "on";
  const muted = status?.muted;
  const inputs = getMenuBarInputActions(favorites);
  const panel = (primary: React.ReactNode) => (
    <ActionPanel>
      {primary}
      <ActionPanel.Section title="Volume">
        <Action
          title={CONTROL_TITLES.volumeUp}
          icon={Icon.Plus}
          shortcut={{ modifiers: ["cmd"], key: "=" }}
          onAction={() => receiver.stepVolume(1)}
        />
        <Action
          title={CONTROL_TITLES.volumeDown}
          icon={Icon.Minus}
          shortcut={{ modifiers: ["cmd"], key: "-" }}
          onAction={() => receiver.stepVolume(-1)}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Refresh Status"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={refresh}
        />
        <Action
          title="Open Extension Preferences"
          icon={Icon.Gear}
          onAction={openExtensionPreferences}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );

  return (
    <List
      isLoading={loading}
      searchBarPlaceholder="Search controls and favorite inputs"
    >
      {!status && !loading && (
        <List.Item
          title="Receiver unavailable"
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
          subtitle={error ?? undefined}
          actions={
            <ActionPanel>
              <Action
                title="Retry Connection"
                icon={Icon.ArrowClockwise}
                onAction={refresh}
              />
              <Action
                title="Check Receiver Settings"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      )}
      {status && (
        <List.Section title="Denon CEOL" subtitle="⌘= louder · ⌘− quieter">
          <List.Item
            title="Volume"
            icon={Icon.SpeakerHigh}
            subtitle={`Limit ${limit}`}
            accessories={[
              { tag: { value: String(status.volume), color: Color.Blue } },
            ]}
            actions={panel(
              <Action.Push
                title="Set Volume"
                icon={Icon.SpeakerHigh}
                target={<RemoteVolumePicker store={volumeStore} />}
              />,
            )}
          />
          <List.Item
            title="Input"
            icon={Icon.Switch}
            accessories={[{ text: inputLabel(status.input) }]}
            actions={panel(
              <Action.Push
                title="Choose Input"
                icon={Icon.Switch}
                target={
                  <InputPicker
                    current={status.input}
                    onSwitch={refresh}
                    onFavorites={receiver.setFavorites}
                  />
                }
              />,
            )}
          />
          <List.Item
            title="Mute"
            icon={muted ? Icon.SpeakerOff : Icon.Speaker}
            accessories={[
              {
                tag: {
                  value: muted ? "Muted" : "Off",
                  color: muted ? Color.Orange : Color.SecondaryText,
                },
              },
            ]}
            actions={panel(
              <Action
                title={muted ? "Unmute" : "Mute"}
                icon={muted ? Icon.Speaker : Icon.SpeakerOff}
                onAction={() => run("toggleMute")}
              />,
            )}
          />
          <List.Item
            title="Sleep Timer"
            icon={Icon.Clock}
            accessories={
              timer.minutes > 0
                ? [
                    {
                      tag: {
                        value: `≈ ${timer.minutes} min left`,
                        color: Color.Blue,
                      },
                      tooltip: "Estimated from the last timer sent by Raycast",
                    },
                  ]
                : [{ text: "Choose duration" }]
            }
            actions={panel(
              <Action.Push
                title="Set Sleep Timer"
                icon={Icon.Clock}
                target={<SleepTimerPicker onSent={timer.setDeadline} />}
              />,
            )}
          />
          <List.Item
            title="Power"
            icon={Icon.Power}
            accessories={[
              {
                tag: {
                  value: on ? "On" : "Standby",
                  color: on ? Color.Green : Color.SecondaryText,
                },
              },
            ]}
            actions={panel(
              <Action
                title={on ? "Enter Standby" : CONTROL_TITLES.powerOn}
                icon={on ? Icon.Moon : Icon.Power}
                onAction={() => run(on ? commands.standby : commands.powerOn)}
              />,
            )}
          />
        </List.Section>
      )}
      {status && inputs.length > 0 && (
        <List.Section title="Favorite Inputs">
          {inputs.map((input) => (
            <List.Item
              key={input.command}
              title={input.title}
              icon={Icon.Star}
              accessories={
                input.command === "SI" + status.input
                  ? [{ tag: "Current" }]
                  : []
              }
              actions={panel(
                <Action
                  title="Switch Input"
                  icon={Icon.Switch}
                  onAction={() => run(input.command)}
                />,
              )}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
