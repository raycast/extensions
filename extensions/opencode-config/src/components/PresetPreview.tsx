import { Action, ActionPanel, Alert, confirmAlert, Detail, Icon, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { previewTransform } from "../lib/change-preview";
import { applyPreset, ApplyMode, MODE_DESCRIPTIONS, MODE_TITLES, modesFor, Preset, replacedKeys } from "../lib/presets";
import { loadExtensionSchema, recordActivePreset } from "../lib/raycast";
import { Scope, scopeDisplayName } from "../lib/scope";
import { commit } from "./commit";

async function load(scope: Scope, preset: Preset, mode: ApplyMode) {
  const { schema } = await loadExtensionSchema(scope.fileKind);
  const preview = await previewTransform(scope.path, schema, scope.fileKind, (data) =>
    applyPreset(data, preset, mode, schema),
  );
  return { preview, replaced: mode === "replace-sections" ? replacedKeys(preset, schema) : [] };
}

export interface PresetPreviewProps {
  preset: Preset;
  scope: Scope;
  mode?: ApplyMode;
  onApplied?: () => void;
}

/** Shows exactly what applying a preset would change, then applies it. */
export function PresetPreview({ preset, scope, mode: initialMode, onApplied }: PresetPreviewProps) {
  const { pop } = useNavigation();
  const modes = modesFor(preset);
  const [mode, setMode] = useState<ApplyMode>(initialMode && modes.includes(initialMode) ? initialMode : modes[0]);
  const { data, isLoading, error, revalidate } = usePromise(load, [scope, preset, mode]);
  const preview = data?.preview;

  const lines = [
    `# Apply "${preset.name}"`,
    "",
    `**To:** ${scopeDisplayName(scope)}  `,
    `**Mode:** ${MODE_TITLES[mode]}`,
    "",
  ];
  lines.push(`_${MODE_DESCRIPTIONS[mode]}_`, "");
  if (preset.description) lines.push(preset.description, "");
  if (preset.warning) lines.push(`> ⚠️ ${preset.warning}`, "");
  if (error) {
    lines.push(`Couldn't prepare the preview: ${error.message}`);
  } else if (preview) {
    if (data.replaced.length > 0) {
      lines.push(`**Replaced settings:** ${data.replaced.map((k) => `\`${k}\``).join(", ")}`, "");
    }
    if (preview.changes.length === 0) {
      lines.push("✅ Nothing to change — this file already has everything in this preset.");
    } else {
      if (preview.creates) lines.push("The file doesn't exist yet and will be created.", "");
      if (preview.newIssues.length > 0) {
        lines.push(
          "> ❗ The result wouldn't pass OpenCode's schema, so it can't be applied:",
          ...preview.newIssues.map((i) => `> - \`${i.label}\`: ${i.message}`),
          "",
        );
      }
      lines.push(
        `### Changes (+${preview.diff.added} −${preview.diff.removed})`,
        "",
        "Comments elsewhere in the file are kept, and a backup is saved first.",
        "",
        "```diff",
        preview.diff.text,
        "```",
      );
    }
  }

  async function apply() {
    if (!preview) return;
    if (mode === "replace-all" && preview.changes.length > 0) {
      const confirmed = await confirmAlert({
        title: `Reset ${scopeDisplayName(scope)}?`,
        message: "Every setting except $schema is replaced by the preset. A backup is saved first.",
        primaryAction: { title: "Replace File", style: Alert.ActionStyle.Destructive },
      });
      if (!confirmed) return;
    }
    const ok = await commit(scope, preview.changes, `Applied ${preset.name}`, {
      expected: preview.version,
      onStale: revalidate,
    });
    if (!ok) return;
    await recordActivePreset(scope.id, { presetId: preset.id, mode, appliedAt: new Date().toISOString() });
    onApplied?.();
    pop();
  }

  const canApply = Boolean(preview && preview.newIssues.length === 0 && !scope.readOnly);
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`Apply ${preset.name}`}
      markdown={lines.join("\n")}
      actions={
        <ActionPanel>
          {error && <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />}
          {canApply && (
            <Action
              title={preview?.changes.length ? "Apply Preset" : "Mark as Active"}
              icon={Icon.Check}
              style={mode === "replace-all" ? Action.Style.Destructive : Action.Style.Regular}
              onAction={apply}
            />
          )}
          {modes.length > 1 && (
            <ActionPanel.Submenu
              title="Change Mode"
              icon={Icon.Switch}
              shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
            >
              {modes.map((m) => (
                <Action
                  key={m}
                  title={MODE_TITLES[m]}
                  icon={m === mode ? Icon.CheckCircle : Icon.Circle}
                  onAction={() => setMode(m)}
                />
              ))}
            </ActionPanel.Submenu>
          )}
          {preview && <Action.CopyToClipboard title="Copy Diff" content={preview.diff.text} />}
        </ActionPanel>
      }
    />
  );
}
