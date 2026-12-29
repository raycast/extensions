import { PopToRootType, showHUD } from "@raycast/api";

export async function finishCommand(title: string) {
  try {
    await showHUD(title, {
      clearRootSearch: true,
      popToRootType: PopToRootType.Immediate,
    });
  } catch (error) {
    // A display failure must never suggest repeating a successful command.
    console.error("Could not display command confirmation", error);
  }
}

export function volumeMessage(level: number | null) {
  return level === null
    ? "Volume request sent · Level unknown"
    : `Volume ${level}`;
}
