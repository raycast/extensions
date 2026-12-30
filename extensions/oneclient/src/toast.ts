import { open, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { CLI_DOWNLOAD, isUnusable } from "./cli";

const running = new Set<string>();

export async function withToast(
  doing: string,
  done: string,
  failed: string,
  work: (toast: Toast) => Promise<string | false | void>,
) {
  if (running.has(doing)) return false;
  running.add(doing);
  try {
    const toast = await showToast({ style: Toast.Style.Animated, title: doing });
    const message = await work(toast);
    if (message === false) {
      await toast.hide();
      return false;
    }
    toast.style = Toast.Style.Success;
    toast.title = done;
    toast.message = message || undefined;
    return true;
  } catch (error) {
    await showFailureToast(error, {
      title: failed,
      ...(isUnusable(error) && { primaryAction: { title: "Get the CLI", onAction: () => open(CLI_DOWNLOAD) } }),
    });
    return false;
  } finally {
    running.delete(doing);
  }
}
