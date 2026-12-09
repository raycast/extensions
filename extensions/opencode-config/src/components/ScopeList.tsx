import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Image,
  Keyboard,
  launchCommand,
  LaunchType,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, useCachedPromise, useCachedState } from "@raycast/utils";
import path from "node:path";
import { newConfigText, readConfigFile, writeConfigFile } from "../lib/config-file";
import { contractHome } from "../lib/paths";
import { ProjectEntry, removeProject } from "../lib/projects";
import { ActiveRecord, Preset, presetStatus, PresetStatus } from "../lib/presets";
import {
  listProjectEntries,
  loadActivePresets,
  loadAllPresets,
  loadExtensionSchema,
  updateProjectList,
  writeOptions,
} from "../lib/raycast";
import { globalScopes, projectScopes, Scope, scopeFileLabel } from "../lib/scope";
import { checkHealth, ConfigHealth } from "../lib/summary";
import { AddProjectForm } from "./AddProjectForm";
import { FileActions } from "./FileActions";
import { MigrationPreview } from "./MigrationPreview";
import { SavePresetForm } from "./PresetForms";
import { PresetList } from "./PresetList";
import { scopeMarkdown } from "./scope-detail";
import { SectionList } from "./SectionList";
import { LoadErrorList } from "./LoadErrorList";

interface ScopeItem {
  scope: Scope;
  health?: ConfigHealth;
  /** Preset last applied to this file, and whether it's still in effect. */
  preset?: { name: string; status: PresetStatus };
}

interface ProjectGroup {
  entry: ProjectEntry;
  items: ScopeItem[];
  /** Both possible files, for creating one when none exists. */
  candidates: Scope[];
}

interface RootData {
  global: ScopeItem[];
  projects: ProjectGroup[];
}

type PresetContext = { presets: Preset[]; active: Record<string, ActiveRecord> };

async function summarize(scope: Scope, context: PresetContext): Promise<ScopeItem> {
  if (!scope.exists) return { scope };
  const [{ schema }, doc] = await Promise.all([loadExtensionSchema(scope.fileKind), readConfigFile(scope.path)]);
  const record = context.active[scope.id];
  const preset = record && context.presets.find((p) => p.id === record.presetId);
  return {
    scope,
    health: checkHealth(doc, schema),
    preset:
      preset && !doc.errors.length ? { name: preset.name, status: presetStatus(preset, doc.data, record) } : undefined,
  };
}

async function loadRoot(onlyProject: string): Promise<RootData> {
  let entries: ProjectEntry[];
  if (onlyProject) {
    entries = [{ dir: onlyProject, source: "pinned" }];
  } else {
    entries = await listProjectEntries();
  }
  const [{ presets }, active] = await Promise.all([loadAllPresets(), loadActivePresets()]);
  const context: PresetContext = { presets, active };
  const global = onlyProject
    ? []
    : await Promise.all(
        globalScopes()
          .filter((s) => s.kind !== "system" || s.exists)
          .map((scope) => summarize(scope, context)),
      );
  const projects = await Promise.all(
    entries.map(async (entry) => {
      const candidates = projectScopes(entry.dir);
      const items = await Promise.all(candidates.filter((s) => s.exists).map((scope) => summarize(scope, context)));
      return { entry, items, candidates };
    }),
  );
  return { global, projects };
}

function scopeIcon(scope: Scope): Icon {
  switch (scope.kind) {
    case "global":
      return Icon.Globe;
    case "cli":
      return Icon.Terminal;
    case "system":
      return Icon.Building;
    default:
      return Icon.Folder;
  }
}

function statusColor(item: ScopeItem): Color | undefined {
  const health = item.health;
  if (!health) return undefined;
  if (health.parseErrors.length > 0 || health.issues.length > 0) return Color.Red;
  if (health.outdated.length > 0) return Color.Orange;
  return undefined;
}

function statusAccessories(item: ScopeItem): List.Item.Accessory[] {
  const result: List.Item.Accessory[] = [];
  const { health, scope } = item;
  if (!scope.exists) result.push({ tag: { value: "Not Created", color: Color.SecondaryText } });
  if (health?.parseErrors.length) result.push({ tag: { value: "Syntax Error", color: Color.Red } });
  if (health?.outdated.length) {
    result.push({ tag: { value: `${health.outdated.length} Outdated`, color: Color.Orange } });
  }
  if (health?.issues.length) result.push({ tag: { value: `${health.issues.length} Invalid`, color: Color.Red } });
  if (item.preset) {
    const modified = item.preset.status === "modified";
    result.push({
      tag: { value: item.preset.name, color: modified ? Color.Orange : Color.Green },
      icon: Icon.Layers,
      tooltip: modified ? "Preset applied, but the file was changed since" : "Active preset",
    });
  }
  if (scope.readOnly) result.push({ icon: Icon.Lock, tooltip: "Read-only" });
  return result;
}

/** How much the project is used in OpenCode, from its session history. */
function usageAccessories(entry: ProjectEntry | undefined): List.Item.Accessory[] {
  if (!entry?.sessions) return [];
  const sessions = `${entry.sessions} OpenCode session${entry.sessions === 1 ? "" : "s"}`;
  const result: List.Item.Accessory[] = [{ text: String(entry.sessions), icon: Icon.Bubble, tooltip: sessions }];
  if (entry.lastUsed) {
    const last = new Date(entry.lastUsed);
    result.push({ date: last, tooltip: `Last used ${last.toLocaleString()}` });
  }
  return result;
}

export function ScopeList({ onlyProject }: { onlyProject?: string }) {
  const [showDetail, setShowDetail] = useCachedState("scopes.showDetail", false);
  const { data, isLoading, error, revalidate } = useCachedPromise(loadRoot, [onlyProject ?? ""], {
    onError: (error) => {
      void showFailureToast(error, { title: "Couldn't read OpenCode config" });
    },
  });

  async function createFile(scope: Scope) {
    try {
      await writeConfigFile(scope.path, newConfigText(scope.fileKind), writeOptions());
      await showToast({ style: Toast.Style.Success, title: `Created ${contractHome(scope.path)}` });
      revalidate();
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't create config file" });
    }
  }

  async function remove(entry: ProjectEntry) {
    await updateProjectList((list) => removeProject(list, entry.dir));
    await showToast({ style: Toast.Style.Success, title: `Removed ${path.basename(entry.dir)} from the list` });
    revalidate();
  }

  const generalActions = (
    <ActionPanel.Section>
      {!onlyProject && (
        <Action.Push
          title="Add Project…"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          target={<AddProjectForm onAdded={revalidate} />}
        />
      )}
      <Action
        title="Run Config Doctor"
        icon={Icon.Heartbeat}
        onAction={async () => {
          try {
            await launchCommand({ name: "config-doctor", type: LaunchType.UserInitiated });
          } catch (error) {
            await showFailureToast(error, {
              title: "Couldn't open Config Doctor",
              message: "Check that the Config Doctor command is enabled in Raycast settings.",
            });
          }
        }}
      />
      <Action
        title={showDetail ? "Hide Details" : "Show Details"}
        icon={Icon.Sidebar}
        shortcut={{ modifiers: ["cmd"], key: "d" }}
        onAction={() => setShowDetail(!showDetail)}
      />
      <Action
        title="Reload"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </ActionPanel.Section>
  );

  function renderScope(item: ScopeItem, options: { title: string; subtitle?: string; entry?: ProjectEntry }) {
    const { scope } = item;
    const tint = statusColor(item);
    const icon: Image.ImageLike = tint ? { source: scopeIcon(scope), tintColor: tint } : scopeIcon(scope);
    return (
      <List.Item
        key={scope.id}
        icon={icon}
        title={options.title}
        subtitle={showDetail ? undefined : options.subtitle}
        keywords={[scope.path, ...(options.subtitle ? [options.subtitle] : [])]}
        accessories={showDetail ? undefined : [...statusAccessories(item), ...usageAccessories(options.entry)]}
        detail={<List.Item.Detail markdown={scopeMarkdown(scope, item.health, item.preset)} />}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              <Action.Push
                title="Open Settings"
                icon={Icon.Gear}
                target={<SectionList scope={scope} onDidChange={revalidate} />}
              />
              {!scope.exists && !scope.readOnly && (
                <Action title="Create File" icon={Icon.NewDocument} onAction={() => createFile(scope)} />
              )}
              {!scope.readOnly && (item.health?.outdated.length ?? 0) > 0 && (
                <Action.Push
                  title="Migrate Outdated Settings…"
                  icon={Icon.Wand}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
                  target={<MigrationPreview scope={scope} onDidChange={revalidate} />}
                />
              )}
              {!scope.readOnly && (
                <Action.Push
                  title="Apply Preset…"
                  icon={Icon.Layers}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                  target={<PresetList scope={scope} onDidChange={revalidate} />}
                />
              )}
              {scope.exists && (
                <Action.Push
                  title="Save as Preset…"
                  icon={Icon.SaveDocument}
                  shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
                  target={<SavePresetForm scope={scope} onSaved={revalidate} />}
                />
              )}
              {options.entry && !onlyProject && (
                <Action
                  title="Remove from List"
                  icon={Icon.MinusCircle}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => remove(options.entry!)}
                />
              )}
            </ActionPanel.Section>
            <FileActions scope={scope} onDidChange={revalidate} />
            {generalActions}
          </ActionPanel>
        }
      />
    );
  }

  function renderProject(group: ProjectGroup) {
    const name = path.basename(group.entry.dir) || group.entry.dir;
    const subtitle = contractHome(group.entry.dir);
    if (group.items.length > 0) {
      return group.items.map((item) =>
        renderScope(item, {
          title: group.items.length > 1 ? `${name} · ${scopeFileLabel(item.scope)}` : name,
          subtitle,
          entry: group.entry,
        }),
      );
    }
    return (
      <List.Item
        key={group.entry.dir}
        icon={{ source: Icon.Folder, tintColor: Color.SecondaryText }}
        title={name}
        subtitle={showDetail ? undefined : subtitle}
        accessories={
          showDetail
            ? undefined
            : [{ tag: { value: "No Config", color: Color.SecondaryText } }, ...usageAccessories(group.entry)]
        }
        detail={
          <List.Item.Detail
            markdown={`## ${name}\n\n\`${subtitle}\`\n\nThis folder has no OpenCode config yet. Create \`opencode.json\` to share settings with the repository, or \`.opencode/opencode.json\` to keep them next to agents, commands and skills.`}
          />
        }
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              {group.candidates.map((scope) => (
                <Action.Push
                  key={scope.id}
                  title={`Open Settings (${scopeFileLabel(scope)})`}
                  icon={Icon.Gear}
                  target={<SectionList scope={scope} onDidChange={revalidate} />}
                />
              ))}
              {group.candidates.map((scope) => (
                <Action
                  key={`create-${scope.id}`}
                  title={`Create ${scopeFileLabel(scope)}`}
                  icon={Icon.NewDocument}
                  onAction={() => createFile(scope)}
                />
              ))}
              {!onlyProject && (
                <Action
                  title="Remove from List"
                  icon={Icon.MinusCircle}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => remove(group.entry)}
                />
              )}
            </ActionPanel.Section>
            {generalActions}
          </ActionPanel>
        }
      />
    );
  }

  if (error) {
    return (
      <LoadErrorList error={error} isLoading={isLoading} title="Couldn't Read OpenCode Config" onRetry={revalidate} />
    );
  }

  return (
    <List isLoading={isLoading} isShowingDetail={showDetail} searchBarPlaceholder="Search config files and projects">
      {!onlyProject && (
        <List.Section title="OpenCode">
          {data?.global.map((item) =>
            renderScope(item, { title: item.scope.title, subtitle: contractHome(item.scope.path) }),
          )}
        </List.Section>
      )}
      <List.Section title="Projects" subtitle={data ? String(data.projects.length) : undefined}>
        {data?.projects.flatMap(renderProject)}
        {!onlyProject && data && data.projects.length === 0 && (
          <List.Item
            key="add-project"
            icon={Icon.Plus}
            title="Add a Project…"
            subtitle={showDetail ? undefined : "Folders you use OpenCode in appear here automatically"}
            detail={
              <List.Item.Detail markdown="## Add a Project\n\nFolders you've started OpenCode sessions in appear here automatically. You can also add a folder by hand, or set **Project Roots** in the extension preferences to find folders with OpenCode config." />
            }
            actions={
              <ActionPanel>
                <Action.Push title="Add Project…" icon={Icon.Plus} target={<AddProjectForm onAdded={revalidate} />} />
                {generalActions}
              </ActionPanel>
            }
          />
        )}
      </List.Section>
    </List>
  );
}
