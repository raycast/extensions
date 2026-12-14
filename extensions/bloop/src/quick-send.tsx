import { LaunchProps, showHUD, showToast, Toast } from "@raycast/api";
import * as bloop from "./lib/bloop";
import { parseAddress } from "./lib/format";

/** An email in one line, from the Raycast bar: to, subject and message, and Enter sends it. */
export default async function QuickSend(props: LaunchProps<{ arguments: Arguments.QuickSend }>) {
  const { to, subject, body } = props.arguments;
  const toast = await showToast({ style: Toast.Style.Animated, title: "Sending…" });
  try {
    await bloop.send({ to, subject, body });
    await toast.hide();
    await showHUD(`✉ Sent to ${parseAddress(to.split(",")[0]).name}`);
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Couldn't send";
    toast.message = error instanceof Error ? error.message : String(error);
  }
}
