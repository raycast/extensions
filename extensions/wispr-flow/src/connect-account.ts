import { showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { callTool } from "./mcp/client";
import { isRecord } from "./mcp/normalize";

export default async function Command() {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Connecting to Wispr Flow",
  });
  try {
    const result = await callTool("get_account_info");
    const name =
      isRecord(result.json) && typeof result.json.name === "string"
        ? result.json.name
        : undefined;
    await toast.hide();
    await showHUD(
      name ? `Connected to Wispr Flow as ${name}` : "Connected to Wispr Flow",
    );
  } catch (error) {
    await toast.hide();
    await showFailureToast(error, { title: "Could not connect to Wispr Flow" });
  }
}
