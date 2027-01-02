import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { api } from "./lib/config";
import { reconnect } from "./lib/auth";

export default async function Connect() {
  try {
    const courses = await api(await reconnect()).courses();
    await showHUD(`Brightspace connected · ${courses.length} active courses`);
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Connect to Brightspace" });
  }
}
