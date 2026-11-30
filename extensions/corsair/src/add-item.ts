import { LaunchProps, Toast, launchCommand, LaunchType, showToast } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";

import { createItem } from "./lib/corsair";
import { showError } from "./lib/format";
import { corsairAuth } from "./lib/oauth";

async function addItem(props: LaunchProps<{ arguments: Arguments.AddItem }>) {
  const title = props.arguments.title.trim();
  const toast = await showToast({ style: Toast.Style.Animated, title: "Adding item" });
  try {
    await createItem(title.slice(0, 200));
    toast.style = Toast.Style.Success;
    toast.title = "Added to your items";
    toast.message = title;
    toast.primaryAction = {
      title: "Open My Items",
      shortcut: { modifiers: ["cmd", "shift"], key: "o" },
      onAction: () => launchCommand({ name: "my-items", type: LaunchType.UserInitiated }),
    };
  } catch (err) {
    toast.hide();
    await showError(err, "Couldn't add the item");
  }
}

export default withAccessToken(corsairAuth)(addItem);
