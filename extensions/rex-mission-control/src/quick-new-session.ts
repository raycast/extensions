import { closeMainWindow, LaunchProps } from "@raycast/api";
import { createQuickSession, ensureRexInstalled } from "./lib/quick-open";
import { showError } from "./lib/setup";

/** Quickly creates and focuses a Rex session on this Mac without opening the form */
export default async function Command(props: LaunchProps<{ arguments: Arguments.QuickNewSession }>) {
  try {
    if (!(await ensureRexInstalled())) {
      return;
    }

    await closeMainWindow();
    await createQuickSession(props.arguments.sessionName);
  } catch (error) {
    await showError(error, "Couldn't Create Rex Session");
  }
}
