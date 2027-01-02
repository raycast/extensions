import { environment, showHUD } from "@raycast/api";
import { loadCatalog } from "./lib/catalog.ts";
import { artFromPreferences, defaultConfig } from "./lib/defaults.ts";
import { formatFailureMessage, inspectSession, sendControl, startSession } from "./lib/ipc.ts";
import type { Plan } from "./lib/types.ts";
import { combineEffectiveRules, findMissingCategoryIds } from "./lib/validate.ts";
import {
  runWithHUD,
  confirmAllowPlan,
  drainLocalEventsSilently,
  getExtensionPrefs,
  refreshMenuBar,
} from "./ui/raycast.ts";

export default async function ToggleFocusSessionCommand() {
  await runWithHUD(async () => {
    await drainLocalEventsSilently();
    const snapshot = inspectSession(environment.supportPath);

    if (snapshot.active && snapshot.state) {
      if (snapshot.needsRecovery) {
        await showHUD("Run “Start Focus Session” to recover the active session.");
        return;
      }

      // Convert toggle to explicit complete (completes even if paused)
      const outcome = await sendControl(environment.supportPath, snapshot.state.id, { op: "complete" });
      if (outcome.status === "acked") {
        if (outcome.ack.ok) {
          await drainLocalEventsSilently();
          await refreshMenuBar();
          await showHUD("Focus session completed");
          return;
        }
        await showHUD(formatFailureMessage(outcome.ack.error));
        return;
      }

      await showHUD("Timed out waiting for daemon confirmation. Check Menu Bar Focus Timer before retrying.");
      return;
    }

    // Idle: start the last accepted configuration (default on first use)
    const catalog = await loadCatalog(environment.supportPath);
    const lastConfig = snapshot.state?.plan.config ?? defaultConfig();
    const missingCategories = findMissingCategoryIds(lastConfig.categoryIds, catalog.categories);
    if (missingCategories.length > 0) {
      await showHUD(`Deleted focus categories (${missingCategories.join(", ")}). Open Start Focus Session to update.`);
      return;
    }

    const plan: Plan = {
      config: lastConfig,
      effective: combineEffectiveRules(lastConfig, catalog.categories),
      art: artFromPreferences(getExtensionPrefs(), snapshot.state?.plan.art),
    };

    if (!(await confirmAllowPlan(plan, "Start Focus Session"))) return;
    const outcome = await startSession(environment.supportPath, plan);
    if (outcome.status === "acked") {
      if (outcome.ack.ok) {
        await drainLocalEventsSilently();
        await refreshMenuBar();
        await showHUD(`Focus started: ${outcome.ack.state.plan.config.goal}`);
        return;
      }
      await showHUD(formatFailureMessage(outcome.ack.error));
      return;
    }

    if (outcome.status === "spawn_error") {
      await showHUD(outcome.message);
      return;
    }

    await showHUD("Timed out waiting for daemon confirmation. Check Menu Bar Focus Timer before retrying.");
  });
}
