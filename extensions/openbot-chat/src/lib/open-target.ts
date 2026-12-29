import { open, showToast, Toast } from "@raycast/api";
import { existsSync } from "fs";
import { OPENBOT_APP_PATH } from "./automation";
import { COPY } from "./messages";

/** Present once this extension is on the main branch of raycast/extensions. */
const README_URL = "https://github.com/raycast/extensions/blob/main/extensions/openbot-chat/README.md";

export async function openReadme(): Promise<void> {
  await open(README_URL);
}

export async function openInOpenBot(): Promise<void> {
  if (!existsSync(OPENBOT_APP_PATH)) {
    await showToast({ style: Toast.Style.Failure, title: COPY.notInstalled });
    return;
  }
  await open(OPENBOT_APP_PATH);
}
