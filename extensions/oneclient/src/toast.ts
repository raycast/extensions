import { open, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { CLI_DOWNLOAD, isUnusable } from "./cli";

const running = new Map<string, Promise<Toast>>();

export async function withToast(
  doing: string,
  done: string,
  failed: string,
  work: (toast: Toast) => Promise<string | false | void>,
  key = doing,
) {
  const same = running.get(key);
  if (same) {
    await (await same).show();
    return false;
  }
  const shown = showToast({ style: Toast.Style.Animated, title: doing });
  running.set(key, shown);
  try {
    const toast = await shown;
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
    running.delete(key);
  }
}
