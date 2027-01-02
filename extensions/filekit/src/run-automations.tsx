import { environment, LaunchType, showHUD } from "@raycast/api";
import { basename, dirname, join } from "node:path";
import { executeWorkflow } from "./lib/actions/workflow-flows";
import { getPrefs } from "./lib/prefs";
import { raycastStorage } from "./lib/storage/kv";
import {
  type AutomationState,
  blockedReason,
  createAutomationStateStore,
  createAutomationStore,
  isDue,
  newFiles,
  noteBackgroundRun,
  seenAfterRun,
  snapshotFolder,
  syncDestinations,
  takesSubfolders,
  touchedByRun,
} from "./lib/workflows/automation";
import { createWorkflowStore } from "./lib/workflows/engine";
import { defaultInputValues } from "./lib/workflows/variables";

/**
 * Runs due automations. Raycast starts this every 10 minutes in the background (and you can run it
 * yourself). Each run is in Workflow History with Roll Back.
 */
export default async function Command() {
  const prefs = getPrefs();
  if (environment.launchType === LaunchType.Background) await noteBackgroundRun(raycastStorage);
  const [automations, workflows] = await Promise.all([
    createAutomationStore(raycastStorage).read(),
    createWorkflowStore(raycastStorage).read(),
  ]);
  const stateStore = createAutomationStateStore(raycastStorage);
  const state = await stateStore.read();
  const now = Date.now();
  let ran = 0;
  for (const a of automations) {
    const workflow = workflows.find((w) => w.id === a.workflowId);
    const s: AutomationState = { ...(state[a.workflowId] ?? {}), lastCheck: now };
    const blocked = blockedReason(a, workflow);
    if (blocked || !workflow || !isDue(a, state[a.workflowId], now)) {
      state[a.workflowId] = { ...s, ...(blocked ? { lastResult: blocked } : {}) };
      continue;
    }
    try {
      const inputs = defaultInputValues(workflow.inputs);
      const scope = { subfolders: takesSubfolders(workflow), exclude: syncDestinations(workflow, inputs) };
      const kind = scope.subfolders ? "items" : "files";
      const snapshot = await snapshotFolder(a.folder, scope);
      let names = Object.keys(snapshot).sort();
      if (a.kind === "watch") {
        const r = newFiles(snapshot, state[a.workflowId]?.seen, now);
        names = r.names;
        s.seen = r.nextSeen;
      }
      if (names.length > 0) {
        const { run, result } = await executeWorkflow(
          names.map((n) => join(a.folder, n)),
          workflow,
          inputs,
          prefs,
          {
            quiet: true,
            trigger: a.kind === "watch" ? `Automatic: ${names.length} new ${kind}` : "Automatic: scheduled",
          },
        );
        if (a.kind === "watch" && s.seen) {
          // Remember the workflow's own outputs, or a resize next to its input would be "new" next time.
          // Use the time recorded when each change finished, not whatever the file has by now.
          const after = await snapshotFolder(a.folder, scope);
          const touched = touchedByRun(a.folder, result.records, after);
          // An output with no journal record (shouldn't happen) is remembered as it is now, so it can't loop.
          for (const p of result.paths) {
            const name = basename(p);
            if (dirname(p) === a.folder && !touched.has(name) && !names.includes(name) && after[name] !== undefined) {
              touched.set(name, after[name]);
            }
          }
          s.seen = seenAfterRun(s.seen, touched, after);
        }
        s.lastResult = `${run.status}: ${names.length} ${kind}`;
        ran += 1;
      } else if (a.kind === "schedule") s.lastResult = "Nothing to do";
      s.lastRun = a.kind === "schedule" || names.length > 0 ? now : s.lastRun;
    } catch (error) {
      s.lastResult = `Failed: ${error instanceof Error ? error.message : String(error)}`;
    }
    state[a.workflowId] = s;
  }
  await stateStore.write(state);
  if (environment.launchType === LaunchType.UserInitiated) {
    await showHUD(
      automations.length === 0
        ? "No automations set up"
        : ran
          ? `Ran ${ran} automation${ran === 1 ? "" : "s"}`
          : "Nothing was due",
    );
  }
}
