import { launchCommand, LaunchType, showHUD } from "@raycast/api";

import { showFailureHUD } from "./lib/errors";
import { chooseLoginCode } from "./lib/login-code-choice";
import { copyLoginCode, focusedTabSite, LOGIN_CODE_WINDOW_MINUTES, recentLoginCodes } from "./lib/login-codes";
import { openSession } from "./lib/session";

export default async function Command(): Promise<void> {
  try {
    const session = await openSession("copy-login-code");
    const [codes, tabSite] = await Promise.all([recentLoginCodes(session), focusedTabSite().catch(() => null)]);
    const choice = chooseLoginCode(codes, tabSite);
    if (choice.kind === "none") {
      await showHUD(`No login code arrived in the last ${LOGIN_CODE_WINDOW_MINUTES} minutes`);
    } else if (choice.kind === "one") {
      await copyLoginCode(choice.code);
    } else {
      await launchCommand({ name: "login-codes", type: LaunchType.UserInitiated });
    }
  } catch (error) {
    await showFailureHUD("Could not copy a login code", error, "mail_read");
  }
}
