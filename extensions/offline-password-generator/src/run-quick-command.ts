import { Clipboard, showHUD } from "@raycast/api";
import { concealedCopyOptions } from "./lib/clipboard";
import { failureMessage } from "./lib/errors";
import { showSafeFailure } from "./show-safe-failure";
import { createPasswordResult } from "./lib/password-result";
import { type ProfileMeta } from "./lib/profile-meta";
import { type PasswordProfile } from "./lib/profiles";
import { resolveQuickConfig } from "./lib/quick-resolve";
import { createRaycastConfigStore, createRaycastProfileMetaStore, createRaycastProfileStore } from "./lib/storage";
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

    let profiles: PasswordProfile[] = [];
    let meta: ProfileMeta | null = null;
    try {
      const loadedProfiles = await createRaycastProfileStore().load();
      if (loadedProfiles.status === "valid") {
        profiles = loadedProfiles.profiles;
      }
      const loadedMeta = await createRaycastProfileMetaStore().load();
      if (loadedMeta.status === "valid" || loadedMeta.status === "missing") {
        meta = loadedMeta.meta;
      }
    } catch {
      profiles = [];
      meta = null;
    }
    const selected = resolveQuickConfig(decision.config, mode, profiles, meta);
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
      await showSafeFailure(failureMessage("copy"));
      return;
    }

    await showHUD("Password copied");
  } catch {
    await showSafeFailure(failureMessage("load"));
  }
}
