import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  Image,
  Keyboard,
  List,
  showInFinder,
  showToast,
  Toast,
  trash,
} from "@raycast/api";
import { showFailureToast, useCachedPromise, useCachedState } from "@raycast/utils";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { readConfigFile } from "../lib/config-file";
import { contractHome } from "../lib/paths";
import { MODE_TITLES, modesFor, Preset, presetStatus, PresetStatus, serializePreset } from "../lib/presets";
import {
  loadActivePresets,
  loadAllPresets,
  presetFile,
  presetsDir,
  recordActivePreset,
  savePreset,
} from "../lib/raycast";
import type { Scope } from "../lib/scope";
import { loadTargets, Target } from "../lib/targets";
import { EditPresetForm, ImportPresetForm, SavePresetForm } from "./PresetForms";
import { PresetPreview } from "./PresetPreview";
import { LoadErrorList } from "./LoadErrorList";

const STATUS: Record<
  NonNullable<PresetStatus>,
  { label: string; color: Color; icon: Image.ImageLike; tooltip: string }
> = {
  active: {
    label: "Active",
    color: Color.Green,
    icon: { source: Icon.CheckCircle, tintColor: Color.Green },
    tooltip: "Applied here and still in effect",
  },
  modified: {
    label: "Modified",
    color: Color.Orange,
    icon: { source: Icon.CircleProgress50, tintColor: Color.Orange },
    tooltip: "Applied here, but the file was changed since",
  },
  matches: {
    label: "Matches",
    color: Color.Blue,
    icon: { source: Icon.Circle, tintColor: Color.Blue },
    tooltip: "The file already contains everything in this preset",
  },
};

/**
 * Presets plus their status in the target file. Only the statuses leave this function: the file's
 * content can hold API keys, and this result is cached on disk.
 */
async function loadPresetData(scopeId: string, scopePath: string) {
  const [{ presets, errors }, active, doc] = await Promise.all([
    loadAllPresets(),
    loadActivePresets(),
    scopePath ? readConfigFile(scopePath) : undefined,
  ]);
  const record = active[scopeId];
  const data = doc && !doc.errors.length ? doc.data : {};
  const statuses: Record<string, PresetStatus> = {};
  if (scopePath) for (const preset of presets) statuses[preset.id] = presetStatus(preset, data, record);
  return { presets, errors, record, statuses };
}

function presetMarkdown(preset: Preset): string {
  const lines = [`## ${preset.name}`, ""];
  if (preset.description) lines.push(preset.description, "");
  if (preset.warning) lines.push(`> ⚠️ ${preset.warning}`, "");
  lines.push(
    `**For:** ${preset.kind === "cli" ? "CLI & TUI settings" : "OpenCode config"}  `,
    `**Default mode:** ${MODE_TITLES[modesFor(preset)[0]]}`,
    "",
  );
  lines.push(
    Object.keys(preset.config).length
      ? "```json\n" + JSON.stringify(preset.config, null, 2) + "\n```"
      : "_Empty: resets the file to OpenCode's defaults._",
  );
  return lines.join("\n");
}

async function exportToDownloads(preset: Preset) {
  const dir = path.join(os.homedir(), "Downloads");
  const base = preset.builtIn ? preset.id.replace("builtin:", "") : preset.id;
  let file = path.join(dir, `${base}.opencode-preset.json`);
  for (
    let i = 2;
    await fs.stat(file).then(
      () => true,
      () => false,
    );
    i++
  ) {
    file = path.join(dir, `${base}-${i}.opencode-preset.json`);
  }
  await fs.writeFile(file, serializePreset(preset), "utf8");
  await showToast({ style: Toast.Style.Success, title: `Exported to ${contractHome(file)}` });
  await showInFinder(file);
}

export interface PresetListProps {
  /** Apply to this file only. Without it, a dropdown picks the target. */
  scope?: Scope;
  onDidChange?: () => void;
}

export function PresetList({ scope: fixedScope, onDidChange }: PresetListProps) {
  const [targetId, setTargetId] = useCachedState("presets.target", "global");
  const [showDetail, setShowDetail] = useCachedState("presets.showDetail", true);
  const {
    data: targets,
    isLoading: loadingTargets,
    error: targetsError,
    revalidate: reloadTargets,
  } = useCachedPromise(() => loadTargets(true), [], {
    execute: !fixedScope,
    keepPreviousData: true,
  });
  const target: Target | undefined = fixedScope
    ? { scope: fixedScope, label: fixedScope.title }
    : (targets?.find((t) => t.scope.id === targetId) ?? targets?.[0]);
  const scope = target?.scope;

  const { data, isLoading, error, revalidate } = useCachedPromise(
    loadPresetData,
    [scope?.id ?? "", scope?.path ?? ""],
    {
      execute: Boolean(scope),
      onError: (error) => {
        void showFailureToast(error, { title: "Couldn't load presets" });
      },
    },
  );
  const changed = () => {
    revalidate();
    onDidChange?.();
  };

  const presets = (data?.presets ?? []).filter((p) => p.kind === scope?.fileKind);
  const mine = presets.filter((p) => !p.builtIn);
  const builtIns = presets.filter((p) => p.builtIn);

  const globalActions = (
    <ActionPanel.Section>
      {scope && !scope.readOnly && (
        <Action.Push
          title="Save Current Config as Preset…"
          icon={Icon.SaveDocument}
          shortcut={Keyboard.Shortcut.Common.New}
          target={<SavePresetForm scope={scope} onSaved={changed} />}
        />
      )}
      <Action.Push
        title="Import Preset…"
        icon={Icon.Download}
        shortcut={{ modifiers: ["cmd", "shift"], key: "i" }}
        target={<ImportPresetForm onSaved={changed} />}
      />
      <Action
        title="Show Presets Folder"
        icon={Icon.Finder}
        onAction={async () => {
          await fs.mkdir(presetsDir, { recursive: true });
          await showInFinder(presetsDir);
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

  function item(preset: Preset) {
    const status = data && scope ? data.statuses[preset.id] : undefined;
    const accessories: List.Item.Accessory[] = [];
    if (status && !showDetail) {
      accessories.push({
        tag: { value: STATUS[status].label, color: STATUS[status].color },
        tooltip: STATUS[status].tooltip,
      });
    }
    if (preset.warning && !showDetail) accessories.push({ icon: { source: Icon.Warning, tintColor: Color.Orange } });
    const file = presetFile(preset);
    return (
      <List.Item
        key={preset.id}
        icon={status ? STATUS[status].icon : preset.builtIn ? Icon.Stars : Icon.Document}
        title={preset.name}
        subtitle={showDetail ? undefined : preset.description}
        keywords={[preset.description ?? ""]}
        accessories={accessories}
        detail={
          <List.Item.Detail
            markdown={presetMarkdown(preset)}
            metadata={
              status ? (
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.TagList title="Here">
                    <List.Item.Detail.Metadata.TagList.Item text={STATUS[status].label} color={STATUS[status].color} />
                  </List.Item.Detail.Metadata.TagList>
                </List.Item.Detail.Metadata>
              ) : undefined
            }
          />
        }
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              {scope && !scope.readOnly && (
                <Action.Push
                  title={`Apply to ${target?.label ?? "File"}…`}
                  icon={Icon.Check}
                  target={<PresetPreview preset={preset} scope={scope} onApplied={changed} />}
                />
              )}
              {status && scope && (
                <Action
                  title="Forget Active Preset"
                  icon={Icon.XMarkCircle}
                  onAction={async () => {
                    await recordActivePreset(scope.id, undefined);
                    changed();
                  }}
                />
              )}
            </ActionPanel.Section>
            <ActionPanel.Section>
              <Action.Push
                title={preset.builtIn ? "Copy to My Presets…" : "Edit Preset…"}
                icon={preset.builtIn ? Icon.CopyClipboard : Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={<EditPresetForm preset={preset} onSaved={changed} />}
              />
              {!preset.builtIn && (
                <Action
                  title="Duplicate"
                  icon={Icon.CopyClipboard}
                  shortcut={Keyboard.Shortcut.Common.Duplicate}
                  onAction={async () => {
                    const copy = await savePreset({ ...preset, id: "", name: `${preset.name} (Copy)` });
                    await showToast({ style: Toast.Style.Success, title: `Created "${copy.name}"` });
                    changed();
                  }}
                />
              )}
              <Action.CopyToClipboard
                title="Copy Preset JSON"
                content={serializePreset(preset)}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
              <Action
                title="Export to Downloads"
                icon={Icon.Upload}
                shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
                onAction={() => exportToDownloads(preset)}
              />
              {file && (
                <Action
                  title="Delete Preset"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={async () => {
                    const ok = await confirmAlert({
                      title: `Delete "${preset.name}"?`,
                      message: "The preset file is moved to the Trash. Config files it was applied to don't change.",
                      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
                    });
                    if (!ok) return;
                    await trash(file);
                    changed();
                  }}
                />
              )}
            </ActionPanel.Section>
            {globalActions}
          </ActionPanel>
        }
      />
    );
  }

  const loadError = error ?? targetsError;
  if (loadError) {
    return (
      <LoadErrorList
        error={loadError}
        isLoading={isLoading || loadingTargets}
        title="Couldn't Load Presets"
        navigationTitle={fixedScope ? `Presets for ${fixedScope.title}` : undefined}
        onRetry={targetsError ? reloadTargets : revalidate}
      />
    );
  }

  return (
    <List
      isLoading={loadingTargets || isLoading}
      isShowingDetail={showDetail && presets.length > 0}
      navigationTitle={fixedScope ? `Presets for ${fixedScope.title}` : undefined}
      searchBarPlaceholder="Search presets"
      searchBarAccessory={
        fixedScope ? undefined : (
          <List.Dropdown tooltip="Apply to" value={scope?.id ?? targetId} onChange={setTargetId}>
            {(targets ?? []).map((t) => (
              <List.Dropdown.Item key={t.scope.id} title={t.label} value={t.scope.id} />
            ))}
          </List.Dropdown>
        )
      }
    >
      <List.EmptyView
        icon={Icon.Layers}
        title="No Presets"
        description="Save a config as a preset or import one."
        actions={<ActionPanel>{globalActions}</ActionPanel>}
      />
      <List.Section title="My Presets" subtitle={mine.length ? String(mine.length) : undefined}>
        {mine.map(item)}
      </List.Section>
      <List.Section title="Built-in">{builtIns.map(item)}</List.Section>
      {data?.errors.length ? (
        <List.Section title="Unreadable Preset Files">
          {data.errors.map((e) => (
            <List.Item
              key={e.file}
              icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
              title={e.file}
              subtitle={e.message}
              actions={
                <ActionPanel>
                  <Action.Open title="Open File" target={path.join(presetsDir, e.file)} />
                  <Action.ShowInFinder path={path.join(presetsDir, e.file)} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}
