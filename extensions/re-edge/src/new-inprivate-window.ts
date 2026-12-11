import { LaunchProps } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { openInPrivateWindow } from "./actions";
import { getApplicationName } from "./utils/appUtils";
import { geNotInstalledMessage } from "./utils/messageUtils";

function looksLikeUrl(input: string): boolean {
  if (/^https?:\/\//i.test(input) || /^edge:\/\//i.test(input)) return true;
  return !input.includes(" ") && input.includes(".");
}

export default async function Command(props: LaunchProps<{ arguments: Arguments.NewInprivateWindow }>) {
  const target = props.arguments?.target?.trim();
  try {
    if (!target) {
      await openInPrivateWindow();
    } else if (looksLikeUrl(target)) {
      const url = /^[a-z]+:\/\//i.test(target) ? target : `https://${target}`;
      await openInPrivateWindow({ url });
    } else {
      await openInPrivateWindow({ query: target });
    }
  } catch (error: unknown) {
    if (error instanceof Error && error.message === geNotInstalledMessage()) {
      await showFailureToast(new Error(`${getApplicationName()} browser is not installed`), {
        title: "Couldn't open InPrivate window",
      });
    } else {
      await showFailureToast(error, { title: "Couldn't open InPrivate window" });
    }
  }
}
