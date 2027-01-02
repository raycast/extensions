import { PopToRootType, closeMainWindow, open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { Target, jumpUrl } from "./target";

/**
 * Opens a .jump file or jump:// link in Jump Desktop. Returns whether macOS accepted it.
 * `onOpened` runs before the window closes, because closing it also ends the command.
 */
export async function openInJump(target: string, name: string, onOpened?: () => Promise<void>): Promise<boolean> {
  try {
    await open(target);
  } catch (error) {
    await showFailureToast(error, { title: `Could not connect to ${name}` });
    return false;
  }

  try {
    await onOpened?.();
  } catch (error) {
    console.error(error);
  }
  await closeMainWindow({ popToRootType: PopToRootType.Immediate });
  return true;
}

export function connectTo(target: Target): Promise<boolean> {
  return openInJump(jumpUrl(target), target.host);
}
