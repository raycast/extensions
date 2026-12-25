import { type LaunchProps, showHUD, showToast, Toast } from "@raycast/api";
import { todayKey } from "./domain";
import { api, showError } from "./lib/weekboard";

export default async function NoteRetroPoint({
  arguments: args,
  fallbackText,
}: LaunchProps<{ arguments: Arguments.NoteRetroPoint }>) {
  const text = (fallbackText ?? args.text).trim();
  if (!text) {
    await showToast({ style: Toast.Style.Failure, title: "The point is empty" });
    return;
  }
  await showToast({ style: Toast.Style.Animated, title: "Noting point" });
  try {
    await api((c) => c.rituals.addPoint({ payload: { text, day: todayKey() } }));
    await showHUD("Noted for the next retro", { clearRootSearch: true });
  } catch (e) {
    await showError("Point not noted", e);
  }
}
