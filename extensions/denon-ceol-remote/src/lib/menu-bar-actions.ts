import {
  DENON_COMMANDS,
  DENON_INPUT_OPTIONS,
  DenonCommand,
  DenonInput,
  formatInputCommand,
} from "./format";
import { filterFavoriteInputOptions } from "./input-favorites";

export interface MenuBarCommandAction {
  title: string;
  subtitle?: string;
  command: DenonCommand;
  successTitle: string;
}

export const MENU_BAR_FAVORITE_INPUTS_SECTION_TITLE = "Favorite Inputs";

export const CONTROL_TITLES = {
  powerOn: "Power On",
  volumeUp: "Volume Up",
  volumeDown: "Volume Down",
  muteOn: "Mute On",
  muteOff: "Mute Off",
} as const;

export const MENU_BAR_CONTROL_ACTIONS: MenuBarCommandAction[] = [
  {
    title: CONTROL_TITLES.powerOn,
    command: DENON_COMMANDS.powerOn,
    successTitle: "Power on sent",
  },
  {
    title: "Standby",
    command: DENON_COMMANDS.standby,
    successTitle: "Standby sent",
  },
  {
    title: CONTROL_TITLES.volumeUp,
    command: DENON_COMMANDS.volumeUp,
    successTitle: "Volume up sent",
  },
  {
    title: CONTROL_TITLES.volumeDown,
    command: DENON_COMMANDS.volumeDown,
    successTitle: "Volume down sent",
  },
  {
    title: CONTROL_TITLES.muteOn,
    command: DENON_COMMANDS.muteOn,
    successTitle: "Mute request sent",
  },
  {
    title: CONTROL_TITLES.muteOff,
    command: DENON_COMMANDS.muteOff,
    successTitle: "Unmute request sent",
  },
];

export function getMenuBarInputActions(
  favoriteInputs: DenonInput[],
): MenuBarCommandAction[] {
  return filterFavoriteInputOptions(DENON_INPUT_OPTIONS, favoriteInputs).map(
    (input) => ({
      title: input.label,
      command: formatInputCommand(input.value),
      successTitle: `Input switch to ${input.label} sent`,
    }),
  );
}
