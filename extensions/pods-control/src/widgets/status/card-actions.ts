import { open, openExtensionPreferences } from "@raycast/api";
import { COMMAND_ACTION_LAUNCHES, launchCommandFromAction } from "./action-launches";
import type { CardAction } from "./card-model";

const BLUETOOTH_SETTINGS_URL = "x-apple.systempreferences:com.apple.BluetoothSettings";

export const CARD_ACTION_TITLES: Record<CardAction, string> = {
  "cycle-listening-mode": COMMAND_ACTION_LAUNCHES["cycle-listening-mode"].commandTitle,
  "toggle-conversation-awareness": COMMAND_ACTION_LAUNCHES["toggle-conversation-awareness"].commandTitle,
  "refresh-pods-status": COMMAND_ACTION_LAUNCHES["refresh-pods-status"].commandTitle,
  "manage-cli": COMMAND_ACTION_LAUNCHES["manage-cli"].commandTitle,
  "open-extension-settings": "Open Extension Settings",
  "open-bluetooth-settings": "Open Bluetooth Settings",
};

export async function runCardAction(action: CardAction): Promise<void> {
  switch (action) {
    case "open-extension-settings":
      await openExtensionPreferences();
      return;
    case "open-bluetooth-settings":
      await open(BLUETOOTH_SETTINGS_URL);
      return;
    default:
      await launchCommandFromAction(action);
  }
}
