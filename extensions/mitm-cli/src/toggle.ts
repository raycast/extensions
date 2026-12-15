import { Toast, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { isMissingDependency } from "./lib/dependencies";
import { openCommand } from "./lib/launch";
import { getStatus, toggleProxy } from "./lib/mitm";

export default async function command() {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Toggling mitmproxy…",
  });

  try {
    const before = await getStatus();
    await toggleProxy();
    const after = await getStatus();

    toast.style = Toast.Style.Success;
    toast.title = after.running ? "mitmproxy on" : "mitmproxy off";
    if (after.running && !before.ca && after.ca) {
      // First start generates the CA, and HTTPS stays broken until the user
      // trusts it, so the toast says where that happens.
      toast.message = "Install the root CA from Proxy Status to decrypt HTTPS";
    } else if (after.running) {
      toast.message = after.service ?? undefined;
    }
  } catch (error) {
    await toast.hide();
    await showFailureToast(error, {
      title: "mitm failed",
      primaryAction:
        error instanceof Error && isMissingDependency(error)
          ? {
              title: "Set Up MITM Proxy",
              onAction: () =>
                openCommand("setup", "Could not open Set Up MITM Proxy"),
            }
          : undefined,
    });
  }
}
