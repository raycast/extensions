import { Alert, confirmAlert, getPreferenceValues, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { waitUntilBack } from "./components";
import { reboot } from "./lib/api";
import { withRouter } from "./lib/session";

export default async function RebootRouter() {
  const { confirmReboot } = getPreferenceValues<Preferences>();
  if (confirmReboot) {
    const agreed = await confirmAlert({
      title: "Reboot the router?",
      message:
        "Internet and Wi-Fi drop for about a minute while it restarts. You can turn this question off in the extension preferences (Ask Before Rebooting).",
      primaryAction: { title: "Reboot", style: Alert.ActionStyle.Destructive },
    });
    if (!agreed) return;
  }
  try {
    await withRouter(reboot);
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Reboot Router" });
    return;
  }
  await showHUD("Router is rebooting — you'll get a message when it's back");
  await waitUntilBack((message) => showHUD(message));
}
