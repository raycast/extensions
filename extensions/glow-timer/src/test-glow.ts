import { Clipboard, showHUD, showToast, Toast } from "@raycast/api";
import { LOG_PATH, previewGlow } from "./lib/timers";

export default async function Command() {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Starting glow…" });
  try {
    await previewGlow();
    await showHUD("Glow is on");
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    toast.style = Toast.Style.Failure;
    toast.title = "Glow failed";
    toast.message = message;
    toast.primaryAction = {
      title: "Copy Error",
      onAction: () => Clipboard.copy(`${message}\nLog file: ${LOG_PATH}`),
    };
  }
}
