import { Keyboard, showToast, Toast } from "@raycast/api";

/** Shows progress, then the outcome, so no change ever fails silently or claims success early. */
export async function runWithToast(
  title: string,
  success: string,
  failure: string,
  action: () => Promise<unknown>,
): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    await action();
    toast.style = Toast.Style.Success;
    toast.title = success;
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = failure;
    toast.message = error instanceof Error ? error.message : String(error);
    return false;
  }
}

/** Cmd on macOS, Ctrl on Windows, both with Shift. */
export function shiftShortcut(key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  return {
    macOS: { modifiers: ["cmd", "shift"], key },
    Windows: { modifiers: ["ctrl", "shift"], key },
  };
}
