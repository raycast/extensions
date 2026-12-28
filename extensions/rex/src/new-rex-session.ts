import { closeMainWindow, LaunchProps } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { createRexSession, ensureRexInstalled } from "./utils/rex";

export default async function Command(props: LaunchProps<{ arguments: Arguments.NewRexSession }>) {
  try {
    if (!(await ensureRexInstalled())) {
      return;
    }

    await closeMainWindow();
    await createRexSession(props.arguments.name);
  } catch (error) {
    await showFailureToast(error, { title: "Failed to create Rex session" });
  }
}
