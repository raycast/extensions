import {
  Clipboard,
  LaunchProps,
  LaunchType,
  Toast,
  closeMainWindow,
  launchCommand,
  showHUD,
  showToast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

import { PartialAdd, addTask, addedMessage } from "./filing";
import { SignedOut } from "./kern";

export default async function Command(props: LaunchProps<{ arguments: Arguments.AddTask }>) {
  const text = props.arguments.text.trim();
  if (!text) return;
  await closeMainWindow({ clearRootSearch: true });
  const toast = await showToast({ style: Toast.Style.Animated, title: "Adding to Kern…" });
  try {
    await showHUD(addedMessage(await addTask(text)));
  } catch (e) {
    // no sign-in, which this command can't show: Sign in to Kern signs in and adds the words after
    if (e instanceof SignedOut) {
      await toast.hide();
      try {
        await launchCommand({ name: "sign-in", type: LaunchType.UserInitiated, context: { text } });
      } catch (launch) {
        // Sign in to Kern couldn't open (switched off in Raycast's settings, say): keep the words and say how to get in
        await Clipboard.copy(text);
        await showFailureToast(launch, {
          title: "Raycast isn't signed in to Kern",
          message: `Run Sign in to Kern (turn it on in Raycast's settings if it's off); it didn't open: ${
            launch instanceof Error ? launch.message : String(launch)
          }. Your words are on the clipboard.`,
        });
      }
      return;
    }
    // nothing may be lost: what didn't reach Kern goes on the clipboard, and the message says what did
    await Clipboard.copy(text);
    toast.style = Toast.Style.Failure;
    if (e instanceof PartialAdd) {
      toast.title = `Added ${e.added.length}, then Kern stopped`;
      toast.message = `${e.summary}. Your words are on the clipboard; add only what's missing.`;
    } else {
      toast.title = "Couldn't add the task";
      toast.message = `${e instanceof Error ? e.message : String(e)}. Your words are on the clipboard.`;
    }
  }
}
