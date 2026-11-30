import { LaunchProps, LaunchType, Toast, launchCommand, showToast } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";

import { createMemory } from "./lib/corsair";
import { showError } from "./lib/format";
import { corsairAuth } from "./lib/oauth";

async function remember(props: LaunchProps<{ arguments: Arguments.Remember }>) {
  const text = props.arguments.text.trim();
  const toast = await showToast({ style: Toast.Style.Animated, title: "Saving memory" });
  try {
    await createMemory(text);
    toast.style = Toast.Style.Success;
    toast.title = "Corsair will remember";
    toast.message = text;
    toast.primaryAction = {
      title: "Open Memories",
      shortcut: { modifiers: ["cmd", "shift"], key: "o" },
      onAction: () => launchCommand({ name: "memories", type: LaunchType.UserInitiated }),
    };
  } catch (err) {
    toast.hide();
    await showError(err, "Couldn't save the memory");
  }
}

export default withAccessToken(corsairAuth)(remember);
