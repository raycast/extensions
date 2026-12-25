import { showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { callTool } from "./mcp/client";

export default async function Command() {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Connecting to Wispr Flow",
  });
  try {
    // Any successful call proves the sign-in works. This one is read-only and small.
    await callTool("search_meetings", { limit: 1 });
    await toast.hide();
    await showHUD("Connected to Wispr Flow");
  } catch (error) {
    await toast.hide();
    await showFailureToast(error, { title: "Could not connect to Wispr Flow" });
  }
}
