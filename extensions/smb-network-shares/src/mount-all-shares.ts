import { runMountAll } from "./mount-runner";
import { showFailureToast } from "@raycast/utils";

export default async function Command() {
  try {
    await runMountAll();
  } catch (error) {
    await showFailureToast(error, { title: "Could not mount shares" });
  }
}
