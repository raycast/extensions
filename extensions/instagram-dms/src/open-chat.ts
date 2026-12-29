import { closeMainWindow, LaunchProps, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { resolveLaunchQuery } from "./bindings";
import { openLaunchTarget } from "./browser";
import { launchHint } from "./instagram";

export default async function Command({
  arguments: { query },
}: LaunchProps<{ arguments: Arguments.OpenChat }>) {
  let target;
  try {
    target = await resolveLaunchQuery(query);
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Load Nicknames" });
    return;
  }
  if (!target) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Nothing to Open",
      message: launchHint,
    });
    return;
  }

  if (await openLaunchTarget(target)) await closeMainWindow();
}
