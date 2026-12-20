import { hasHost } from "./lib/setup";
import {
  Color,
  Icon,
  LaunchProps,
  LaunchType,
  MenuBarExtra,
  launchCommand,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { useCallback } from "react";
import { useReceiver } from "./lib/use-receiver";

import { DENON_COMMANDS, inputLabel } from "./lib/format";

import {
  MENU_BAR_FAVORITE_INPUTS_SECTION_TITLE,
  MENU_BAR_CONTROL_ACTIONS,
  MenuBarCommandAction,
  getMenuBarInputActions,
} from "./lib/menu-bar-actions";
import { getMenuBarStatusPresentation } from "./lib/menu-bar-status";

function getErrorMessage(caught: unknown): string {
  return caught instanceof Error ? caught.message : "Unknown error";
}

function getActionIcon(action: MenuBarCommandAction): Icon {
  switch (action.command) {
    case DENON_COMMANDS.powerOn:
      return Icon.Power;
    case DENON_COMMANDS.standby:
      return Icon.Moon;
    case DENON_COMMANDS.volumeUp:
      return Icon.Plus;
    case DENON_COMMANDS.volumeDown:
      return Icon.Minus;
    case DENON_COMMANDS.muteOn:
      return Icon.SpeakerOff;
    case DENON_COMMANDS.muteOff:
      return Icon.Speaker;
    default:
      return action.command.startsWith("SI") ? Icon.Switch : Icon.Clock;
  }
}

export default function Command(props: LaunchProps) {
  if (!hasHost()) {
    return (
      <MenuBarExtra icon={Icon.Speaker} tooltip="Set Up Your Denon CEOL">
        <MenuBarExtra.Item
          title="Set Receiver Host"
          icon={Icon.Gear}
          onAction={openExtensionPreferences}
        />
      </MenuBarExtra>
    );
  }
  return <ReceiverMenu {...props} />;
}

function ReceiverMenu(props: LaunchProps) {
  const { status, favorites, loading, error, refresh, run } = useReceiver({
    menu: true,
    snapshot: props.launchContext?.useSnapshot === true,
  });

  const openSleepTimerCommand = useCallback(async () => {
    try {
      await launchCommand({
        name: "set-sleep-timer",
        type: LaunchType.UserInitiated,
      });
    } catch (caught) {
      await showHUD(`Could not open sleep timer: ${getErrorMessage(caught)}`);
    }
  }, []);

  const presentation = getMenuBarStatusPresentation(status, error);
  const menuBarInputActions = getMenuBarInputActions(favorites);

  return (
    <MenuBarExtra
      icon={{
        source: status?.muted ? Icon.SpeakerOff : Icon.Speaker,
        tintColor: presentation.iconTintColor,
      }}
      isLoading={loading}
      title={presentation.title}
      tooltip={presentation.tooltip}
    >
      <MenuBarExtra.Section title="Receiver">
        <MenuBarExtra.Item
          icon={Icon.Switch}
          title="Input"
          subtitle={inputLabel(status?.input)}
        />
        <MenuBarExtra.Item
          icon={Icon.Power}
          title="Power"
          subtitle={presentation.powerLabel}
        />
        <MenuBarExtra.Item
          icon={Icon.Speaker}
          title="Volume"
          subtitle={presentation.volumeLabel}
        />
        <MenuBarExtra.Item
          icon={Icon.SpeakerOff}
          title="Mute"
          subtitle={presentation.muteLabel}
        />
        {error ? (
          <MenuBarExtra.Item
            icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
            title="Last Error"
            subtitle={error}
          />
        ) : null}
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Controls">
        {MENU_BAR_CONTROL_ACTIONS.filter(({ command }) => {
          if (!status) return true;
          if (command === DENON_COMMANDS.powerOn) return status.power !== "on";
          if (command === DENON_COMMANDS.standby)
            return status.power !== "standby";
          if (command === DENON_COMMANDS.muteOn) return !status.muted;
          if (command === DENON_COMMANDS.muteOff) return status.muted;
          return true;
        }).map((action) => (
          <MenuBarExtra.Item
            key={action.command}
            icon={getActionIcon(action)}
            title={action.title}
            onAction={() => run(action.command)}
          />
        ))}
        <MenuBarExtra.Item
          icon={Icon.Clock}
          title="Sleep Timer"
          onAction={openSleepTimerCommand}
        />
      </MenuBarExtra.Section>

      {menuBarInputActions.length > 0 ? (
        <MenuBarExtra.Section title={MENU_BAR_FAVORITE_INPUTS_SECTION_TITLE}>
          {menuBarInputActions.map((action) => (
            <MenuBarExtra.Item
              key={action.command}
              icon={getActionIcon(action)}
              title={action.title}
              onAction={() => run(action.command)}
            />
          ))}
        </MenuBarExtra.Section>
      ) : null}

      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          icon={Icon.ArrowClockwise}
          title="Refresh"
          onAction={refresh}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
