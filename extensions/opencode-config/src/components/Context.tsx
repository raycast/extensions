import { Action, ActionPanel, Color, Icon, List, open, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import fs from "node:fs/promises";
import path from "node:path";
import { ReactNode } from "react";
import { getAt, writeTextFile } from "../lib/config-file";
import { listSkills, skillRoots } from "../lib/entities";
import { contractHome, globalConfigDir } from "../lib/paths";
import { loadExtensionSchema, writeOptions } from "../lib/raycast";
import { schemaAt } from "../lib/schema";
import { loadScopeState, Scope, ScopeState } from "../lib/scope";
import { editorFor, humanizeKey, previewValue } from "../lib/values";
import { FieldForm } from "./FieldForm";
import { isNested, nestedView } from "./routes";
import { SectionHeader } from "./SectionHeader";
import { SkillList } from "./Skills";
import { LoadErrorList } from "./LoadErrorList";

/** AGENTS.md for a scope: the project's root file, or the global one in the config folder. */
export function agentsMdPath(scope: Scope): string {
  return scope.projectDir ? path.join(scope.projectDir, "AGENTS.md") : path.join(globalConfigDir(), "AGENTS.md");
}

const AGENTS_TEMPLATE = `# Agent Instructions

Describe the project, how to build and test it, and the conventions agents should follow.
`;

async function loadContext(scope: Scope) {
  const [state, skillCounts, agentsMd] = await Promise.all([
    loadScopeState(scope, loadExtensionSchema),
    Promise.all(skillRoots(scope).map((r) => listSkills(r.dir).then((s) => s.length))),
    fs.stat(agentsMdPath(scope)).then(
      () => true,
      () => false,
    ),
  ]);
  return { state, skills: skillCounts.reduce((a, b) => a + b, 0), agentsMd };
}

/** The editor for one top-level setting: a nested list or a form. */
export function settingTarget(state: ScopeState, key: string, changed: () => void): ReactNode | undefined {
  const schema = state.schema.schema;
  const node = schemaAt(schema, [key], state.doc.data);
  if (!node) return undefined;
  const value = getAt(state.doc.data, [key]);
  const effective = state.merged ? getAt(state.merged.value, [key]) : value;
  const editor = editorFor(schema, node, value ?? effective);
  if (isNested(editor)) return nestedView(state.scope, [key], editor, humanizeKey(key), changed);
  return (
    <FieldForm
      scope={state.scope}
      path={[key]}
      editor={editor}
      value={value}
      inheritedHint={value === undefined && effective !== undefined ? previewValue(effective) : undefined}
      onSaved={changed}
    />
  );
}

export function ContextView({ scope, keys, onDidChange }: { scope: Scope; keys: string[]; onDidChange?: () => void }) {
  const { data, isLoading, error, revalidate } = usePromise(loadContext, [scope]);
  const changed = () => {
    revalidate();
    onDidChange?.();
  };
  const agentsMd = agentsMdPath(scope);

  async function createAgentsMd() {
    await writeTextFile(agentsMd, AGENTS_TEMPLATE, writeOptions());
    await showToast({ style: Toast.Style.Success, title: `Created ${contractHome(agentsMd)}` });
    changed();
    await open(agentsMd);
  }

  const setting = (key: string, icon: Icon, subtitle: string) => {
    if (!data) return null;
    const value = getAt(data.state.doc.data, [key]);
    const target = settingTarget(data.state, key, changed);
    if (!target || !(data.state.schema.schema.properties ?? {})[key]) return null;
    return (
      <List.Item
        icon={icon}
        title={humanizeKey(key)}
        subtitle={subtitle}
        accessories={[{ text: previewValue(value) }]}
        actions={
          <ActionPanel>
            <Action.Push title={`Edit ${humanizeKey(key)}`} icon={Icon.Pencil} target={target} />
          </ActionPanel>
        }
      />
    );
  };

  if (error) {
    return (
      <LoadErrorList
        error={error}
        isLoading={isLoading}
        title="Couldn't Read This Config"
        navigationTitle={"Skills, Instructions & References"}
        onRetry={revalidate}
      />
    );
  }

  return (
    <List isLoading={isLoading} navigationTitle="Skills, Instructions & References">
      {data && (
        <>
          <SectionHeader state={data.state} title="Context" keys={keys} changed={changed} />
          <List.Section title="Skills">
            <List.Item
              icon={Icon.Stars}
              title="Installed Skills"
              subtitle={scope.projectDir ? "In this project and globally" : "In your global skill folders"}
              accessories={[{ text: `${data.skills} here` }]}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Show Skills"
                    icon={Icon.Stars}
                    target={<SkillList scope={scope} onDidChange={changed} />}
                  />
                </ActionPanel>
              }
            />
            {setting("skills", Icon.Folder, "Extra folders or URLs to load skills from")}
          </List.Section>
          <List.Section title="Instructions">
            <List.Item
              icon={data.agentsMd ? Icon.Document : { source: Icon.Document, tintColor: Color.SecondaryText }}
              title="AGENTS.md"
              subtitle={contractHome(agentsMd)}
              accessories={data.agentsMd ? [] : [{ tag: { value: "Not Created", color: Color.SecondaryText } }]}
              actions={
                <ActionPanel>
                  {data.agentsMd ? (
                    <>
                      <Action.Open title="Open AGENTS.md" icon={Icon.Document} target={agentsMd} />
                      <Action.ShowInFinder path={agentsMd} />
                    </>
                  ) : (
                    !scope.readOnly && <Action title="Create AGENTS.md" icon={Icon.Plus} onAction={createAgentsMd} />
                  )}
                </ActionPanel>
              }
            />
            {setting("instructions", Icon.Text, "Extra instruction files or URLs")}
          </List.Section>
          <List.Section title="References">
            {setting("references", Icon.Link, "Repositories and folders agents can read")}
          </List.Section>
        </>
      )}
    </List>
  );
}
