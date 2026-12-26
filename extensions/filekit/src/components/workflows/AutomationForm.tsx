import {
  Action,
  ActionPanel,
  Form,
  Icon,
  openExtensionPreferences,
  showHUD,
  showInFinder,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { createDeeplink, usePromise } from "@raycast/utils";
import { homedir } from "node:os";
import { join } from "node:path";
import { useState } from "react";
import { conflictHandlers } from "../../lib/create-flow";
import { showFailure } from "../../lib/feedback";
import { createFile } from "../../lib/filesystem/create";
import type { Preferences } from "../../lib/prefs";
import { raycastStorage } from "../../lib/storage/kv";
import {
  type Automation,
  backgroundRunsActive,
  createAutomationStateStore,
  createAutomationStore,
  MIN_EVERY_MINUTES,
  takesSubfolders,
} from "../../lib/workflows/automation";
import { linkWithContext, workflowScript } from "../../lib/workflows/links";
import { isDestructive, type Workflow } from "../../lib/workflows/types";
import { defaultInputValues } from "../../lib/workflows/variables";

const store = () => createAutomationStore(raycastStorage);
export const baseLink = () => createDeeplink({ command: "run-workflow" });

/** Run a workflow on a folder automatically: on a schedule, or when new files appear. */
export function AutomationForm({ workflow }: { workflow: Workflow }) {
  const { pop } = useNavigation();
  const { data, isLoading } = usePromise(async () => ({
    automation: (await store().read()).find((a) => a.workflowId === workflow.id),
    state: (await createAutomationStateStore(raycastStorage).read())[workflow.id],
    active: await backgroundRunsActive(raycastStorage),
  }));
  const [kind, setKind] = useState<Automation["kind"]>("watch");
  const destructive = workflow.steps.some(isDestructive);
  const syncs = takesSubfolders(workflow);
  const missingInputs = workflow.inputs.filter((i) => !i.defaultValue);
  async function submit(v: {
    enabled: boolean;
    kind: Automation["kind"];
    folder: string[];
    every: string;
    approved?: boolean;
  }) {
    if (!v.folder[0]) return showFailure(new Error("Choose a folder"));
    const automation: Automation = {
      workflowId: workflow.id,
      kind: v.kind,
      folder: v.folder[0],
      everyMinutes: Math.max(MIN_EVERY_MINUTES, Number(v.every) || 60),
      enabled: v.enabled,
      approved: v.approved === true,
    };
    await store().update((list) => [...list.filter((a) => a.workflowId !== workflow.id), automation]);
    if (v.kind === "watch") {
      // Start fresh, so only files added from now on are processed.
      await createAutomationStateStore(raycastStorage).update((s) => ({ ...s, [workflow.id]: {} }));
    }
    if (v.enabled && !data?.active) {
      // The background runner is off by default, so nothing runs in the background until it's needed.
      await showToast({
        style: Toast.Style.Success,
        title: "Automation saved: one more step",
        message: "Turn on “Run FileKit Automations” in Raycast Settings so it can run in the background",
        primaryAction: { title: "Open FileKit Settings", onAction: () => void openExtensionPreferences() },
      });
    } else {
      await showToast({
        style: Toast.Style.Success,
        title: v.enabled ? "Automation on" : "Automation saved (paused)",
        message: "Runs show up in Workflow History",
      });
    }
    pop();
  }
  async function remove() {
    await store().update((list) => list.filter((a) => a.workflowId !== workflow.id));
    await showToast({ style: Toast.Style.Success, title: "Automation removed" });
    pop();
  }
  if (isLoading) return <Form isLoading />;
  const a = data?.automation;
  return (
    <Form
      navigationTitle={`Automate ${workflow.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Automation" icon={Icon.Clock} onSubmit={submit} />
          <Action
            title="Open FileKit Settings"
            icon={Icon.Gear}
            shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
            onAction={openExtensionPreferences}
          />
          {a && (
            <Action title="Remove Automation" icon={Icon.Trash} style={Action.Style.Destructive} onAction={remove} />
          )}
        </ActionPanel>
      }
    >
      <Form.Checkbox id="enabled" title="Automation" label="On" defaultValue={a?.enabled ?? true} />
      <Form.Dropdown id="kind" title="Run" value={a?.kind ?? kind} onChange={(v) => setKind(v as Automation["kind"])}>
        <Form.Dropdown.Item value="watch" title="On new files in a folder" />
        <Form.Dropdown.Item value="schedule" title="On a schedule, on everything in a folder" />
      </Form.Dropdown>
      <Form.FilePicker
        id="folder"
        title="Folder"
        canChooseDirectories
        canChooseFiles={false}
        allowMultipleSelection={false}
        defaultValue={[a?.folder ?? join(homedir(), "Downloads")]}
      />
      {(a?.kind ?? kind) === "schedule" && (
        <Form.Dropdown id="every" title="Every" defaultValue={String(a?.everyMinutes ?? 60)}>
          <Form.Dropdown.Item value="15" title="15 minutes" />
          <Form.Dropdown.Item value="60" title="Hour" />
          <Form.Dropdown.Item value="360" title="6 hours" />
          <Form.Dropdown.Item value="1440" title="Day" />
          <Form.Dropdown.Item value="10080" title="Week" />
        </Form.Dropdown>
      )}
      {syncs && (
        <Form.Description
          title="Folders"
          text="This workflow syncs folders, so it gets the subfolders of the folder above, as well as its files. When watching, a subfolder is synced after something in it changes."
        />
      )}
      {destructive && (
        <Form.Checkbox
          id="approved"
          title="Trash Steps"
          label="Allow moving files to the Trash without asking"
          defaultValue={a?.approved ?? false}
          info="This workflow has a Trash step. Without this, it won't run automatically."
        />
      )}
      {missingInputs.length > 0 && (
        <Form.Description
          title="⚠︎"
          text={`Give ${missingInputs.map((i) => i.label).join(", ")} a default value in the workflow, or it can't run on its own.`}
        />
      )}
      {!data?.active && (
        <Form.Description
          title="⚠︎ One More Step"
          text="Background runs are off. In Raycast Settings → Extensions → FileKit, turn on “Run FileKit Automations” (⌘⇧, opens it). FileKit leaves it off until you set up an automation, so nothing runs in the background before you need it."
        />
      )}
      <Form.Description
        text={`Raycast checks every 10 minutes while it's running, so new files are handled within about 10 minutes; this isn't a live folder watcher. Files still downloading are left for the next check.${data?.state?.lastResult ? `\n\nLast result: ${data.state.lastResult}` : ""}`}
      />
    </Form>
  );
}

/** Saves a .command script that runs the workflow (on given files, or the Finder selection). */
export async function exportScript(workflow: Workflow, prefs: Preferences) {
  try {
    const r = await createFile(
      {
        dir: join(homedir(), "Downloads"),
        name: `${workflow.name.replace(/[/:]/g, "-")}.command`,
        content: workflowScript(workflow.name, workflow.id, baseLink(), defaultInputValues(workflow.inputs)),
        executable: true,
      },
      { ...conflictHandlers(prefs), policy: "keep-both" },
    );
    if (r.status === "created") {
      await showInFinder(r.path);
      await showHUD("Saved a script: double-click it, or pass files to it from Terminal or Shortcuts");
    }
  } catch (e) {
    await showFailure(e);
  }
}

/** A deep link that also sets the workflow's inputs, for Quicklinks and Shortcuts' “Open URLs”. */
export function linkWithInputs(workflow: Workflow): string {
  return linkWithContext(baseLink(), { workflowId: workflow.id, inputs: defaultInputValues(workflow.inputs) });
}
