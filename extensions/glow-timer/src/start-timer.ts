import { LaunchProps, showHUD, showToast, Toast } from "@raycast/api";
import { describeDuration, parseDuration, startTimer } from "./lib/timers";

type Args = { arguments: { duration: string; label?: string } };

export default async function Command(props: LaunchProps<Args>) {
  const { duration, label = "" } = props.arguments;
  const ms = parseDuration(duration);

  if (!ms) {
    await showToast({
      style: Toast.Style.Failure,
      title: `Couldn't read "${duration}"`,
      message: "Try 25m, 1h30m, 90s or 10:00",
    });
    return;
  }

  try {
    const t = startTimer(ms, label);
    const at = new Date(t.endsAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    await showHUD(`⏱ ${label.trim() || describeDuration(ms)} · rings at ${at}`);
  } catch (e) {
    await showToast({ style: Toast.Style.Failure, title: "Couldn't start timer", message: String(e) });
  }
}
