import { closeMainWindow } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { call, openArdia } from "./lib";

export default async function Command() {
  try {
    await closeMainWindow();
    await call("run", { command: "newIncognitoWindow" });
    await openArdia();
  } catch (e) {
    await showFailureToast(e, { title: "Could not open an incognito window" });
  }
}
