import { closeMainWindow, LaunchProps, showToast, Toast } from "@raycast/api";
import { createRexSession, ensureRexInstalled } from "./utils/rex";

export default async function Command(props: LaunchProps<{ arguments: Arguments.NewRexSession }>) {
  try {
    if (!(await ensureRexInstalled())) {
      return;
    }

    await closeMainWindow();
    await createRexSession(props.arguments.name);
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Failed to create Rex session",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
