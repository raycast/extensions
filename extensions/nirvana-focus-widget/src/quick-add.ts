import { showHUD, type LaunchProps } from "@raycast/api";
import { quickCapture } from "./lib/model";
import { writeItem, preferences } from "./lib/nirvana";
import { SIGN_IN_REQUIRED } from "./lib/auth";

export default async function QuickAdd({ arguments: args }: LaunchProps<{ arguments: Arguments.QuickAdd }>) {
  if (!args.title.trim()) return showHUD("Enter a task name");
  const area = preferences().captureArea?.trim();
  try {
    const hint = await writeItem(quickCapture(args.title, area), undefined, "task", area);
    await showHUD(hint || (area ? `Added to Inbox · ${area}` : "Added to Inbox"));
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("Check Default Capture Area")) return showHUD(e.message);
    await showHUD(
      e instanceof Error && e.message === SIGN_IN_REQUIRED
        ? "Sign in through Browse Nirvana"
        : "Check Inbox before retrying",
    );
  }
}
