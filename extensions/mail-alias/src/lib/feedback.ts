import { Clipboard, open, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { API_KEY_URL, describeError, INSTALL_COMMAND, LOGIN_COMMAND, REPO_URL } from "./cli.ts";

export async function showCliError(error: unknown): Promise<void> {
  const info = describeError(error);
  if (info.kind === "not_installed") {
    await showToast({
      style: Toast.Style.Failure,
      title: info.title,
      message: info.message,
      primaryAction: {
        title: "Copy Install Command",
        onAction: async (toast) => {
          await Clipboard.copy(INSTALL_COMMAND);
          await toast.hide();
          await showToast({ style: Toast.Style.Success, title: "Copied install command" });
        },
      },
      secondaryAction: {
        title: "Open Setup Guide",
        onAction: async () => {
          await open(REPO_URL);
        },
      },
    });
    return;
  }

  if (info.kind === "auth") {
    await showToast({
      style: Toast.Style.Failure,
      title: info.title,
      message: info.message,
      primaryAction: {
        title: "Copy Login Command",
        onAction: async (toast) => {
          await Clipboard.copy(LOGIN_COMMAND);
          await toast.hide();
          await showToast({ style: Toast.Style.Success, title: "Copied `mail-alias login`" });
        },
      },
      secondaryAction: {
        title: "Open SimpleLogin API Keys",
        onAction: async () => {
          await open(API_KEY_URL);
        },
      },
    });
    return;
  }

  await showFailureToast(error, {
    title: info.title,
    message: info.message,
  });
}
