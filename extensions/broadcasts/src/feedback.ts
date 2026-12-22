import { showHUD, showToast, Toast } from "@raycast/api";

export async function reportError(error: unknown) {
  await showToast({
    style: Toast.Style.Failure,
    title: "Broadcasts",
    message: error instanceof Error ? error.message : String(error),
  });
}

export async function command(action: () => Promise<string>) {
  try {
    await showHUD(await action());
  } catch (error) {
    await reportError(error);
  }
}
