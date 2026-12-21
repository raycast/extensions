import { environment, showHUD, showToast, Toast } from "@raycast/api";
import { loadCatalog } from "./lib/catalog.ts";
import { artFromPreferences, defaultConfig } from "./lib/defaults.ts";
import { formatFailureMessage, inspectSession, sendControl, startSession } from "./lib/ipc.ts";
import type { Plan } from "./lib/types.ts";
import { combineEffectiveRules, findMissingCategoryIds } from "./lib/validate.ts";
import { confirmAllowPlan, drainLocalEventsSilently, getExtensionPrefs, refreshMenuBar } from "./ui/raycast.ts";

export default async function ToggleFocusSessionCommand() {
  await drainLocalEventsSilently();
  const snapshot = inspectSession(environment.supportPath);

  if (snapshot.active && snapshot.state) {
    if (snapshot.needsRecovery) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Deep Work Focus Daemon Unresponsive",
        message: "Run “Start Focus Session” to recover the active session.",
      });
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
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Complete Session",
        message: formatFailureMessage(outcome.ack.error),
      });
      return;
    }

    await showToast({
      style: Toast.Style.Failure,
      title: "Uncertain Outcome",
      message: "Timed out waiting for daemon confirmation. Check Menu Bar Focus Timer before retrying.",
    });
    return;
  }

  // Idle: start the last accepted configuration (default on first use)
  const catalog = await loadCatalog(environment.supportPath);
  const lastConfig = snapshot.state?.plan.config ?? defaultConfig();
  const missingCategories = findMissingCategoryIds(lastConfig.categoryIds, catalog.categories);
  if (missingCategories.length > 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Last Configuration Needs Update",
      message: `Deleted focus categories (${missingCategories.join(", ")}). Open Start Focus Session to update.`,
    });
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
    await showToast({
      style: Toast.Style.Failure,
      title: "Could Not Start Session",
      message: formatFailureMessage(outcome.ack.error),
    });
    return;
  }

  if (outcome.status === "spawn_error") {
    await showToast({
      style: Toast.Style.Failure,
      title: "Failed to Launch Daemon",
      message: outcome.message,
    });
    return;
  }

  await showToast({
    style: Toast.Style.Failure,
    title: "Uncertain Start Outcome",
    message: "Timed out waiting for daemon confirmation. Check Menu Bar Focus Timer before retrying.",
  });
}
