import { environment, open, showToast, Toast } from "@raycast/api";
import { existsSync } from "fs";
import path from "path";
import { OPENBOT_APP_PATH } from "./automation";
import { COPY } from "./messages";

export async function openReadme(): Promise<void> {
  const readme = path.join(environment.assetsPath, "..", "README.md");
  if (!existsSync(readme)) {
    await showToast({ style: Toast.Style.Failure, title: "README was not found" });
    return;
  }
  await open(readme);
}

export async function openInOpenBot(): Promise<void> {
  if (!existsSync(OPENBOT_APP_PATH)) {
    await showToast({ style: Toast.Style.Failure, title: COPY.notInstalled });
    return;
  }
  await open(OPENBOT_APP_PATH);
}
