import { unmountAllManagedShares } from "./unmount-runner";
import { showFailureToast } from "@raycast/utils";

export default async function Command() {
  try {
    await unmountAllManagedShares();
  } catch (error) {
    await showFailureToast(error, { title: "Could not unmount shares" });
  }
}
