import { closeMainWindow, LaunchProps, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { resolveLaunchQueryWithSuggestions } from "./bindings";
import { launchHint } from "./discord";
import { openLaunchTarget } from "./launcher";

export default async function Command({ arguments: { query } }: LaunchProps<{ arguments: Arguments.OpenChat }>) {
  let result;
  try {
    result = await resolveLaunchQueryWithSuggestions(query);
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Load Nicknames" });
    return;
  }
  if (!result.target) {
    if (result.suggestions.length > 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Shortcut Not Found",
        message: `Did you mean: ${result.suggestions.join(", ")}?`,
      });
    } else {
      await showToast({
        style: Toast.Style.Failure,
        title: "Nothing to Open",
        message: launchHint,
      });
    }
    return;
  }

  if (await openLaunchTarget(result.target)) await closeMainWindow();
}
