import { Clipboard, showHUD, showToast, Toast } from "@raycast/api";
import { concealedCopyOptions } from "./lib/clipboard";
import { failureMessage } from "./lib/errors";
import { createPasswordResult } from "./lib/password-result";
import { configForQuickCommand } from "./lib/quick-dispatch";
import { createRaycastConfigStore } from "./lib/storage";
import { type QuickCommandMode } from "./lib/types";
import { quickPasswordDecision } from "./lib/validate";

export async function runQuickCommand(mode: QuickCommandMode): Promise<void> {
  try {
    const store = createRaycastConfigStore();
    const decision = quickPasswordDecision(await store.load());
    if (decision.action === "abort") {
      await showHUD(decision.message);
      return;
    }

    const selected = configForQuickCommand(decision.config, mode);
    let password: string;
    try {
      password = createPasswordResult(selected).password;
    } catch {
      await showHUD(failureMessage("generate"));
      return;
    }

    try {
      await Clipboard.copy(password, concealedCopyOptions());
    } catch {
      await showToast({ style: Toast.Style.Failure, title: failureMessage("copy") });
      return;
    }

    await showHUD("Password copied");
  } catch {
    await showToast({ style: Toast.Style.Failure, title: failureMessage("load") });
  }
}
