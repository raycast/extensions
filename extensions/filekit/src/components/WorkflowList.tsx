import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  confirmAlert,
  Icon,
  Keyboard,
  List,
  showHUD,
  showInFinder,
} from "@raycast/api";
import { createDeeplink, usePromise } from "@raycast/utils";
import { homedir } from "node:os";
import { join } from "node:path";
import { conflictHandlers } from "../lib/create-flow";
import { showFailure } from "../lib/feedback";
import { createFile } from "../lib/filesystem/create";
import type { Preferences } from "../lib/prefs";
import { raycastStorage } from "../lib/storage/kv";
import { createWorkflowStore, describeStep, newWorkflow } from "../lib/workflows/engine";
import { exportWorkflow, importWorkflow } from "../lib/workflows/io";
import { workflowPresets } from "../lib/workflows/presets";
import { OrganizeRulesList } from "./OrganizeRulesList";
import type { Workflow } from "../lib/workflows/types";
import { SelectionGate } from "./SelectionGate";
import { WorkflowEditor } from "./WorkflowEditor";
import { RunHistoryView } from "./workflows/RunHistoryView";
import { RunWorkflowView } from "./workflows/RunWorkflowView";
import { AutomationForm, exportScript, linkWithInputs } from "./workflows/AutomationForm";

function deeplink(w: Workflow): string {
  return createDeeplink({ command: "run-workflow", context: { workflowId: w.id } });
}

function PresetList({ onAdd }: { onAdd: (w: Workflow) => Promise<void> }) {
  const presets = workflowPresets();
  return (
    <List searchBarPlaceholder="Search workflow templates…" navigationTitle="Workflow Templates" isShowingDetail>
      {presets.map(({ workflow, description }) => (
        <List.Item
          key={workflow.name}
          title={workflow.name}
          icon={{ source: "manage-workflows.png" }}
          detail={
            <List.Item.Detail
              markdown={`**${workflow.name}**\n\n${description}\n\n${workflow.steps.map((s, i) => `${i + 1}. ${describeStep(s)}`).join("\n")}`}
            />
          }
          actions={
            <ActionPanel>
              <Action title="Add to My Workflows" icon={Icon.Plus} onAction={() => onAdd(workflow)} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

/** Saved workflows. With `paths`, ↵ runs on them; in "manage" mode ↵ edits. */
export function WorkflowList({ prefs, paths, manage }: { prefs: Preferences; paths?: string[]; manage?: boolean }) {
  const store = createWorkflowStore(raycastStorage);
  const { data, isLoading, revalidate, mutate } = usePromise(() => store.read());
  const workflows = data ?? [];

  const add = async (w: Workflow) => {
    await mutate(store.update((list) => [...list, w]));
    await showHUD(`Added “${w.name}”`);
  };

  async function create() {
    const w = newWorkflow(`Workflow ${workflows.length + 1}`);
    await mutate(store.update((list) => [...list, w]));
    return w;
  }

  async function exportToFile(w: Workflow) {
    try {
      const r = await createFile(
        { dir: join(homedir(), "Downloads"), name: `${w.name}.filekit-workflow.json`, content: exportWorkflow(w) },
        { ...conflictHandlers(prefs), policy: "keep-both" },
      );
      await showInFinder(r.path);
    } catch (e) {
      await showFailure(e);
    }
  }

  async function importFromClipboard() {
    try {
      const w = importWorkflow((await Clipboard.readText()) ?? "");
      await add(w);
    } catch (e) {
      await showFailure(e, "Couldn't import");
    }
  }

  const runTarget = (w: Workflow) =>
    paths ? (
      <RunWorkflowView paths={paths} workflow={w} prefs={prefs} />
    ) : (
      <SelectionGate>{(sel) => <RunWorkflowView paths={sel} workflow={w} prefs={prefs} />}</SelectionGate>
    );

  const global = (
    <>
      <Action.Push
        title="New Workflow"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        target={<CreateAndEdit create={create} onChange={revalidate} />}
      />
      <Action.Push
        title="Add from Templates…"
        icon={Icon.Wand}
        shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
        target={<PresetList onAdd={add} />}
      />
      <Action
        title="Import from Clipboard"
        icon={Icon.Download}
        shortcut={{ modifiers: ["cmd", "shift"], key: "i" }}
        onAction={importFromClipboard}
      />
      <Action.Push
        title="Run History"
        icon={Icon.Clock}
        shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
        target={<RunHistoryView prefs={prefs} />}
      />
      <Action.Push
        title="Organize Rules"
        icon={{ source: "manage-organize-rules.png" }}
        shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
        target={<OrganizeRulesList />}
      />
    </>
  );

  return (
    <List searchBarPlaceholder="Search workflows…" isLoading={isLoading} isShowingDetail={workflows.length > 0}>
      <List.EmptyView
        icon={{ source: "manage-workflows.png" }}
        title="No workflows yet"
        description="Start from a template such as Optimize Screenshots or Developer Backup, or build your own."
        actions={<ActionPanel>{global}</ActionPanel>}
      />
      {workflows.map((w) => (
        <List.Item
          key={w.id}
          title={w.name}
          icon={{ source: "manage-workflows.png" }}
          accessories={[{ text: `${w.steps.length} step${w.steps.length === 1 ? "" : "s"}` }]}
          detail={
            <List.Item.Detail
              markdown={`${w.steps.length ? w.steps.map((s, i) => `${i + 1}. ${describeStep(s)}`).join("\n") : "_No steps yet._"}${w.inputs.length ? `\n\n**Asks for:** ${w.inputs.map((i) => i.label).join(", ")}` : ""}`}
            />
          }
          actions={
            <ActionPanel>
              {manage ? (
                <>
                  <Action.Push
                    title="Edit Steps"
                    icon={Icon.Pencil}
                    target={<WorkflowEditor id={w.id} onChange={revalidate} />}
                  />
                  <Action.Push
                    title="Run on Finder Selection"
                    icon={Icon.Play}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    target={runTarget(w)}
                  />
                </>
              ) : (
                <>
                  <Action.Push title={`Run ${w.name}`} icon={Icon.Play} target={runTarget(w)} />
                  <Action.Push
                    title="Edit Steps"
                    icon={Icon.Pencil}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    target={<WorkflowEditor id={w.id} onChange={revalidate} />}
                  />
                </>
              )}
              <ActionPanel.Section title="Share and Launch">
                <Action.CreateQuicklink
                  title="Create Quicklink"
                  quicklink={{ name: `FileKit: ${w.name}`, link: deeplink(w) }}
                />
                <Action.CopyToClipboard
                  title="Copy Deeplink"
                  content={deeplink(w)}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
                />
                <Action.CopyToClipboard
                  title="Copy as JSON"
                  content={exportWorkflow(w)}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "j" }}
                />
                <Action title="Export to Downloads" icon={Icon.Upload} onAction={() => exportToFile(w)} />
                {w.inputs.length > 0 && (
                  <Action.CopyToClipboard title="Copy Deeplink with Inputs" content={linkWithInputs(w)} />
                )}
                <Action title="Export as Script" icon={Icon.Terminal} onAction={() => exportScript(w, prefs)} />
                <Action.Push
                  title="Automate…"
                  icon={Icon.Clock}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
                  target={<AutomationForm workflow={w} />}
                />
              </ActionPanel.Section>
              <ActionPanel.Section>
                {global}
                <Action
                  title="Duplicate"
                  icon={Icon.Duplicate}
                  shortcut={Keyboard.Shortcut.Common.Duplicate}
                  onAction={() =>
                    mutate(
                      store.update((list) => [
                        ...list,
                        {
                          ...w,
                          ...newWorkflow(`${w.name} Copy`),
                          steps: w.steps,
                          removeIntermediates: w.removeIntermediates,
                          inputs: w.inputs,
                        },
                      ]),
                    )
                  }
                />
                <Action.Push
                  title="Runs of This Workflow"
                  icon={Icon.Clock}
                  target={<RunHistoryView prefs={prefs} workflowId={w.id} />}
                />
                <Action
                  title="Delete"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={async () => {
                    if (
                      await confirmAlert({
                        title: `Delete “${w.name}”?`,
                        primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
                      })
                    ) {
                      await mutate(store.update((list) => list.filter((x) => x.id !== w.id)));
                    }
                  }}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function CreateAndEdit({ create, onChange }: { create: () => Promise<Workflow>; onChange: () => void }) {
  const { data } = usePromise(create);
  return data ? <WorkflowEditor id={data.id} onChange={onChange} /> : <List isLoading />;
}
