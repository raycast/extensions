import { LaunchProps, showToast, Toast } from "@raycast/api";
import { openInPrivateWindow } from "./actions";
import { DEFAULT_ERROR_TITLE } from "./constants";
import { getApplicationName } from "./utils/appUtils";
import { geNotInstalledMessage } from "./utils/messageUtils";

interface Arguments {
  target?: string;
}

function looksLikeUrl(input: string): boolean {
  if (/^https?:\/\//i.test(input) || /^edge:\/\//i.test(input)) return true;
  return !input.includes(" ") && input.includes(".");
}

export default async function Command(props: LaunchProps<{ arguments: Arguments }>) {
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
    await showToast({
      style: Toast.Style.Failure,
      title: DEFAULT_ERROR_TITLE,
      message:
        error instanceof Error && error.message === geNotInstalledMessage()
          ? `${getApplicationName()} browser is not installed`
          : error instanceof Error
            ? error.message
            : String(error),
    });
  }
}
