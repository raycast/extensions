import { Action, Tool } from "@raycast/api";
import { reboot } from "../lib/api";
import { forgetSession, withRouter } from "../lib/session";

export const confirmation: Tool.Confirmation<void> = async () => ({
  style: Action.Style.Destructive,
  message: "Reboot the router? Internet and Wi-Fi drop for about a minute.",
});

/** Restarts the router, e.g. when the internet stopped working. */
export default async function tool() {
  await withRouter(reboot);
  await forgetSession();
  return "The router is restarting; it's back in about a minute.";
}
