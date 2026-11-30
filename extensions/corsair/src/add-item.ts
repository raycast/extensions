import { LaunchProps, Toast, showToast } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";

import { createItem } from "./lib/corsair";
import { showError } from "./lib/format";
import { openCommand } from "./lib/launch";
import { corsairAuth } from "./lib/oauth";
import { shortcut } from "./lib/shortcuts";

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
      shortcut: shortcut(["cmd", "shift"], "o"),
      onAction: () => openCommand("my-items", "My Items"),
    };
  } catch (err) {
    toast.hide();
    await showError(err, "Couldn't add the item");
  }
}

export default withAccessToken(corsairAuth)(addItem);
