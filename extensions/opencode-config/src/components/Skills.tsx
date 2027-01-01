import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  open,
  showToast,
  Toast,
  trash,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import fs from "node:fs/promises";
import path from "node:path";
import { useState } from "react";
import { getAt, JsonObject, readConfigFile, writeTextFile } from "../lib/config-file";
import { listSkills, Skill, SkillRoot, skillRoots, skillTemplate } from "../lib/entities";
import { EFFECT_TITLES } from "../lib/entries";
import { parseMarkdown, serializeMarkdown } from "../lib/markdown";
import { contractHome } from "../lib/paths";
import { writeOptions } from "../lib/raycast";
import { globalScopes, Scope } from "../lib/scope";
import { commit } from "./commit";
import { LoadErrorList } from "./LoadErrorList";

interface RootSkills {
  root: SkillRoot;
  skills: Skill[];
  inherited: boolean;
}

async function loadSkills(scope: Scope): Promise<RootSkills[]> {
  const own = skillRoots(scope).map((root) => ({ root, inherited: false }));
  const global = scope.projectDir
    ? skillRoots(globalScopes().find((s) => s.kind === "global")!).map((root) => ({ root, inherited: true }))
    : [];
  return Promise.all([...own, ...global].map(async (r) => ({ ...r, skills: await listSkills(r.root.dir) })));
}

/** The skill's folder in the `<id>/SKILL.md` layout, or its file in the flat layout. */
function skillPath(skill: Skill): string {
  return path.basename(skill.file).toUpperCase() === "SKILL.MD" ? path.dirname(skill.file) : skill.file;
}

async function setAutoInvoke(skill: Skill, enabled: boolean) {
  const text = await fs.readFile(skill.file, "utf8");
  const parsed = parseMarkdown(text);
  if (parsed.error) throw new Error(`Fix the frontmatter first: ${parsed.error}`);
  const metadata = {
    ...((parsed.frontmatter.metadata as JsonObject | undefined) ?? {}),
    "opencode/autoinvoke": enabled,
  };
  const changes: JsonObject = { metadata };
  if ("disable-model-invocation" in parsed.frontmatter) changes["disable-model-invocation"] = !enabled;
  await writeTextFile(skill.file, serializeMarkdown(changes, parsed.body, text), writeOptions());
}

export function SkillList({ scope, onDidChange }: { scope: Scope; onDidChange?: () => void }) {
  const { data, isLoading, error, revalidate } = usePromise(loadSkills, [scope]);
  const changed = () => {
    revalidate();
    onDidChange?.();
  };
  const readOnly = scope.readOnly;
  const writableRoots = (data ?? []).filter((r) => !r.inherited).map((r) => r.root);

  async function toggle(skill: Skill) {
    try {
      await setAutoInvoke(skill, !skill.autoInvoke);
      await showToast({
        style: Toast.Style.Success,
        title: skill.autoInvoke ? `${skill.id} hidden from the model` : `${skill.id} offered to the model`,
      });
      changed();
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't change skill" });
    }
  }

  async function addRule(skill: Skill, effect: string) {
    const current = getAt((await readConfigFile(scope.path)).data, ["permissions"]);
    const rules = Array.isArray(current) ? current : [];
    // Replace earlier rules for this skill; the new one goes last, so it wins.
    const next = [
      ...rules.filter((r) => !(isSkillRule(r) && (r as JsonObject).resource === skill.id)),
      { action: "skill", resource: skill.id, effect },
    ];
    if (await commit(scope, [{ path: ["permissions"], value: next }], `${skill.id}: ${EFFECT_TITLES[effect]}`))
      changed();
  }

  const newSkill = <NewSkillForm roots={writableRoots} onCreated={changed} />;

  if (error) {
    return (
      <LoadErrorList
        error={error}
        isLoading={isLoading}
        title="Couldn't Read Skills"
        navigationTitle={"Skills"}
        onRetry={revalidate}
      />
    );
  }

  return (
    <List isLoading={isLoading} navigationTitle="Skills" searchBarPlaceholder="Search skills">
      <List.EmptyView
        icon={Icon.Stars}
        title="No Skills Found"
        description="Skills are folders with a SKILL.md file. Press ⌘N to create one."
        actions={
          !readOnly ? (
            <ActionPanel>
              <Action.Push
                title="New Skill…"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                target={newSkill}
              />
            </ActionPanel>
          ) : undefined
        }
      />
      {(data ?? [])
        .filter((r) => r.skills.length > 0)
        .map(({ root, skills, inherited }) => (
          <List.Section
            key={root.dir}
            title={inherited ? `Global · ${root.label}` : root.label}
            subtitle={`${skills.length} · ${contractHome(root.dir)}`}
          >
            {skills.map((skill) => {
              const accessories: List.Item.Accessory[] = [];
              if (skill.error) accessories.push({ tag: { value: "Invalid", color: Color.Red }, tooltip: skill.error });
              if (!skill.description) {
                accessories.push({
                  tag: { value: "No Description", color: Color.Orange },
                  tooltip: "Skills without a description aren't offered to the model.",
                });
              }
              if (!skill.autoInvoke)
                accessories.push({ tag: { value: "Hidden from Model", color: Color.SecondaryText } });
              return (
                <List.Item
                  key={skill.file}
                  icon={Icon.Stars}
                  title={skill.id}
                  subtitle={skill.description}
                  keywords={[skill.name ?? "", root.label]}
                  accessories={accessories}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section>
                        <Action.Open title="Open Skill File" icon={Icon.Document} target={skill.file} />
                        <Action.OpenWith path={skill.file} shortcut={Keyboard.Shortcut.Common.OpenWith} />
                        <Action.ShowInFinder
                          path={skillPath(skill)}
                          shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                        />
                      </ActionPanel.Section>
                      {!readOnly && (
                        <ActionPanel.Section>
                          {!inherited && !skill.error && (
                            <Action
                              title={skill.autoInvoke ? "Hide from Model" : "Offer to Model"}
                              icon={skill.autoInvoke ? Icon.EyeDisabled : Icon.Eye}
                              shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
                              onAction={() => toggle(skill)}
                            />
                          )}
                          {scope.fileKind === "opencode" && (
                            <ActionPanel.Submenu
                              title="Set Permission"
                              icon={Icon.Shield}
                              shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                            >
                              {["allow", "ask", "deny"].map((effect) => (
                                <Action
                                  key={effect}
                                  title={EFFECT_TITLES[effect]}
                                  onAction={() => addRule(skill, effect)}
                                />
                              ))}
                            </ActionPanel.Submenu>
                          )}
                          {!inherited && (
                            <Action
                              title="Move to Trash"
                              icon={Icon.Trash}
                              style={Action.Style.Destructive}
                              shortcut={Keyboard.Shortcut.Common.Remove}
                              onAction={async () => {
                                const target = skillPath(skill);
                                const ok = await confirmAlert({
                                  title: `Move ${skill.id} to Trash?`,
                                  message: contractHome(target),
                                  primaryAction: { title: "Move to Trash", style: Alert.ActionStyle.Destructive },
                                });
                                if (!ok) return;
                                await trash(target);
                                changed();
                              }}
                            />
                          )}
                        </ActionPanel.Section>
                      )}
                      <ActionPanel.Section>
                        {!readOnly && (
                          <Action.Push
                            title="New Skill…"
                            icon={Icon.Plus}
                            shortcut={Keyboard.Shortcut.Common.New}
                            target={newSkill}
                          />
                        )}
                        <Action.CopyToClipboard
                          title="Copy Skill ID"
                          content={skill.id}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                        <Action
                          title="Reload"
                          icon={Icon.ArrowClockwise}
                          shortcut={Keyboard.Shortcut.Common.Refresh}
                          onAction={revalidate}
                        />
                      </ActionPanel.Section>
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        ))}
      {!readOnly && data && (
        <List.Section>
          <List.Item
            icon={Icon.Plus}
            title="New Skill…"
            actions={
              <ActionPanel>
                <Action.Push title="New Skill…" icon={Icon.Plus} target={newSkill} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
    </List>
  );
}

function isSkillRule(value: unknown): boolean {
  return Boolean(value && typeof value === "object" && (value as JsonObject).action === "skill");
}

function NewSkillForm({ roots, onCreated }: { roots: SkillRoot[]; onCreated: () => void }) {
  const { pop } = useNavigation();
  const [id, setId] = useState("");
  const [description, setDescription] = useState("");
  const [rootDir, setRootDir] = useState(roots.find((r) => r.primary)?.dir ?? roots[0]?.dir ?? "");
  const [error, setError] = useState<string | undefined>();

  async function submit() {
    const trimmed = id.trim();
    if (!/^[a-z0-9][a-z0-9._-]*$/.test(trimmed)) {
      setError("Use lowercase letters, numbers and dashes, e.g. git-release");
      return;
    }
    const file = path.join(rootDir, trimmed, "SKILL.md");
    const exists = await fs.stat(path.dirname(file)).then(
      () => true,
      () => false,
    );
    if (exists) {
      setError(`${contractHome(path.dirname(file))} already exists`);
      return;
    }
    await writeTextFile(file, skillTemplate(trimmed, description.trim()), writeOptions());
    await showToast({ style: Toast.Style.Success, title: `Created ${contractHome(file)}` });
    onCreated();
    pop();
    await open(file);
  }

  return (
    <Form
      navigationTitle="New Skill"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Skill" icon={Icon.Plus} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="id"
        title="Skill ID"
        placeholder="git-release"
        value={id}
        error={error}
        onChange={(v) => {
          setId(v);
          setError(undefined);
        }}
      />
      <Form.TextArea
        id="description"
        title="Description"
        placeholder="When the model should use this skill"
        value={description}
        onChange={setDescription}
        info="Skills without a description aren't offered to the model."
      />
      <Form.Dropdown id="root" title="Location" value={rootDir} onChange={setRootDir}>
        {roots.map((root) => (
          <Form.Dropdown.Item key={root.dir} title={`${root.label} (${contractHome(root.dir)})`} value={root.dir} />
        ))}
      </Form.Dropdown>
      <Form.Description text="Creates <location>/<id>/SKILL.md and opens it in your editor." />
    </Form>
  );
}
