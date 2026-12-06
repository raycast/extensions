import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename, dirname } from "node:path";
import { useMemo } from "react";
import { actionIcon, allFileActions, inspectSelection } from "./registry";
import type { FileAction } from "./file-action-types";
import { pasteHere } from "../lib/actions/flows";
import { tildePath } from "../lib/actions/paths";
import { showFailure } from "../lib/feedback";
import { getPrefs } from "../lib/prefs";
import { raycastStorage } from "../lib/storage/kv";
import { createCutStore } from "../lib/actions/cut";
import { RunWorkflowView } from "./workflows/RunWorkflowView";
import { createWorkflowStore, describeStep } from "../lib/workflows/engine";

const SECTIONS: FileAction["section"][] = ["Clipboard", "File Management", "Convert & Compress", "Developer Tools"];

export function FileActionsList({ paths, usedFolder = false }: { paths: string[]; usedFolder?: boolean }) {
  const prefs = useMemo(getPrefs, []);
  const info = usePromise(inspectSelection, [paths]);
  const cut = usePromise(() => createCutStore(raycastStorage).read());
  const workflows = usePromise(() => createWorkflowStore(raycastStorage).read());
  const all = allFileActions();
  const sel = info.data;
  const visible = sel ? all.filter((a) => !a.applies || a.applies(sel)) : [];
  const names = paths.map((p) => basename(p));
  const summary = paths.length === 1 ? names[0] : `${paths.length} items`;
  // With nothing selected, the actions apply to the Finder window's folder, and pasting goes into it.
  const pasteDir = usedFolder ? paths[0] : dirname(paths[0]);
  const subtitle =
    paths.length === 1 ? tildePath(dirname(paths[0])) : names.slice(0, 3).join(", ") + (names.length > 3 ? "…" : "");

  return (
    <List
      isLoading={info.isLoading}
      navigationTitle={summary}
      searchBarPlaceholder={
        usedFolder ? `Nothing selected — actions for the folder ${summary}` : `Actions for ${summary}`
      }
    >
      {cut.data && (
        <List.Section title="FileKit Clipboard">
          <List.Item
            title={`Paste ${cut.data.items.length === 1 ? basename(cut.data.items[0].path) : `${cut.data.items.length} Cut Items`} Here`}
            subtitle={`into ${basename(pasteDir)}`}
            icon="paste-here.png"
            actions={
              <ActionPanel>
                <Action
                  title="Paste Here"
                  icon={Icon.Clipboard}
                  onAction={() => pasteHere(pasteDir, prefs).catch(showFailure)}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {SECTIONS.map((section) => (
        <List.Section key={section} title={section} subtitle={section === "Clipboard" ? subtitle : undefined}>
          {visible
            .filter((a) => a.section === section)
            .map((a) => (
              <List.Item
                key={a.id}
                title={a.title}
                icon={actionIcon(a)}
                keywords={a.keywords}
                actions={
                  <ActionPanel>
                    {a.element ? (
                      a.element(paths)
                    ) : a.view ? (
                      <Action.Push title={a.title} icon={a.icon} target={a.view(paths, prefs)} />
                    ) : (
                      <Action title={a.title} icon={a.icon} onAction={() => a.run?.(paths, prefs).catch(showFailure)} />
                    )}
                    <Action.ShowInFinder path={paths[0]} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} />
                  </ActionPanel>
                }
              />
            ))}
        </List.Section>
      ))}
      {(workflows.data?.length ?? 0) > 0 && (
        <List.Section title="Workflows">
          {workflows.data?.map((w) => (
            <List.Item
              key={w.id}
              title={w.name}
              subtitle={w.steps.map(describeStep).join(" → ")}
              icon="run-workflow.png"
              keywords={["workflow"]}
              actions={
                <ActionPanel>
                  <Action.Push
                    title={`Run ${w.name}`}
                    icon={Icon.Play}
                    target={<RunWorkflowView paths={paths} workflow={w} prefs={prefs} />}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
