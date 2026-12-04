import { showHUD, showToast, Toast } from "@raycast/api";
import { api } from "./lib/config";
import { reconnect } from "./lib/auth";

export default async function Connect() {
  try {
    const courses = await api(await reconnect()).courses();
    await showHUD(`Brightspace connected · ${courses.length} active courses`);
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not connect Brightspace",
      message: error instanceof Error ? error.message : "Sign-in failed.",
    });
  }
}
