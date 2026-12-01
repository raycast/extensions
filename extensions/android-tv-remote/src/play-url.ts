import { Clipboard, LaunchProps, Toast, showHUD, showToast } from "@raycast/api";
import { openUrlOrMediaOnTv } from "./core/router";

export default async function PlayUrlCommand(props: LaunchProps<{ arguments: Arguments.PlayUrl }>) {
  let target: string | undefined = props.arguments?.urlOrQuery?.trim();
  if (!target) {
    target = (await Clipboard.readText())?.trim();
  }

  if (!target) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No URL or query provided",
      message: "Pass a YouTube/streaming URL or copy one to your clipboard first.",
    });
    return;
  }

  const toast = await showToast({ style: Toast.Style.Animated, title: "Opening on Android TV…" });
  try {
    const res = await openUrlOrMediaOnTv(target);
    await showHUD(res.summary);
  } catch (err) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could not open on TV";
    toast.message = err instanceof Error ? err.message : String(err);
  }
}
