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

import { PartialAdd, addTask } from "./filing";
import { SignedOut } from "./kern";
import { dayName, dayOf } from "./model";

export default async function Command(props: LaunchProps<{ arguments: Arguments.AddTask }>) {
  const text = props.arguments.text.trim();
  if (!text) return;
  await closeMainWindow({ clearRootSearch: true });
  const toast = await showToast({ style: Toast.Style.Animated, title: "Adding to Kern…" });
  try {
    const { added, notFiled, missed } = await addTask(text);
    const first = added[0];
    const lost = missed.length ? ` (without ${missed.join(", ")})` : "";
    if (notFiled) {
      await showHUD(`Saved, not filed: ${notFiled}`);
    } else if (added.length === 1) {
      const when = first.when ? ` · ${dayName(first.when, dayOf(new Date()))}` : "";
      await showHUD(
        `${first.space ? `Saved to ${first.space}` : "Saved, needs a space"}: ${first.title}${when}${lost}`,
      );
    } else {
      await showHUD(`Saved ${added.length} tasks${lost}`);
    }
  } catch (e) {
    // no sign-in, which this command can't show: Sign in to Kern signs in and adds the words after
    if (e instanceof SignedOut) {
      await toast.hide();
      await launchCommand({ name: "sign-in", type: LaunchType.UserInitiated, context: { text } });
      return;
    }
    // nothing may be lost: what didn't reach Kern goes on the clipboard, and the message says what did
    await Clipboard.copy(text);
    toast.style = Toast.Style.Failure;
    if (e instanceof PartialAdd) {
      toast.title = `Added ${e.added.length}, then Kern stopped`;
      toast.message = `${e.message}. Your words are on the clipboard; add only what's missing.`;
    } else {
      toast.title = "Couldn't add the task";
      toast.message = `${e instanceof Error ? e.message : String(e)}. Your words are on the clipboard.`;
    }
  }
}
