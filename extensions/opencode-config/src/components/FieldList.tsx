import { Action, ActionPanel, Color, Icon, Image, Keyboard, List } from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import type { JsonPath } from "../lib/config-file";
import { FieldRow, listFields } from "../lib/fields";
import { loadExtensionSchema } from "../lib/raycast";
import { layerLabel, loadScopeState, Scope, ScopeState } from "../lib/scope";
import { humanizeKey, previewValue, toJsonText } from "../lib/values";
import { commit } from "./commit";
import { FieldForm } from "./FieldForm";
import { FileActions } from "./FileActions";
import { ModelList } from "./ModelList";
import { isNested, nestedView } from "./routes";
import { containsSecret } from "../lib/secrets";
import { LoadErrorList } from "./LoadErrorList";

export interface FieldListProps {
  scope: Scope;
  title: string;
  basePath?: JsonPath;
  /** Top-level keys shown, for sections. */
  keys?: string[];
  onDidChange?: () => void;
}

function sourceLabel(state: ScopeState, row: FieldRow): string | undefined {
  if (!row.source || row.source === state.scope.id) return undefined;
  const layer = state.layers.find((l) => l.id === row.source);
  return layer ? layerLabel(layer) : undefined;
}

/** Where the effective value comes from, relative to this file. */
function inheritance(state: ScopeState, row: FieldRow): { label: string; overridden: boolean } | undefined {
  const label = sourceLabel(state, row);
  if (!label) return undefined;
  const ownIndex = state.layers.findIndex((l) => l.id === state.scope.id);
  const sourceIndex = state.layers.findIndex((l) => l.id === row.source);
  return { label, overridden: row.value !== undefined && sourceIndex > ownIndex };
}

function rowIcon(row: FieldRow, inherited: boolean): Image.ImageLike {
  if (row.unknown) return { source: Icon.QuestionMarkCircle, tintColor: Color.Red };
  if (row.outdated) return { source: Icon.Warning, tintColor: Color.Orange };
  if (isNested(row.editor)) return Icon.List;
  if (row.value !== undefined) return { source: Icon.CircleFilled, tintColor: Color.Blue };
  if (inherited) return { source: Icon.CircleProgress50, tintColor: Color.SecondaryText };
  return { source: Icon.Circle, tintColor: Color.SecondaryText };
}

function detailMarkdown(state: ScopeState, row: FieldRow): string {
  const lines = [`## ${humanizeKey(row.key)}`, "", `\`${row.path.join(".")}\``, ""];
  if (row.unknown) {
    lines.push("> ❗ OpenCode's schema doesn't know this key. It may be a typo or a removed setting.", "");
  }
  if (row.outdated) {
    lines.push(
      `> ⚠️ **Outdated.** This key is deprecated in OpenCode V2.${row.outdated.replacement ? ` Use \`${row.outdated.replacement}\` instead.` : ""}`,
      "",
    );
  }
  lines.push(row.info.description ?? "_No description in the OpenCode schema._", "");
  lines.push("### In This File", "");
  lines.push(row.value === undefined ? "_Not set_" : "```json\n" + toJsonText(row.value) + "\n```", "");
  const inherited = inheritance(state, row);
  if (inherited) {
    lines.push(
      inherited.overridden ? `### Overridden by ${inherited.label}` : `### Inherited from ${inherited.label}`,
      "",
      "```json\n" + toJsonText(row.effective) + "\n```",
    );
  }
  if (row.editor.info.enumValues) {
    lines.push("", `**Allowed:** ${row.editor.info.enumValues.map((v) => `\`${JSON.stringify(v)}\``).join(", ")}`);
  }
  return lines.join("\n");
}

export function FieldList({ scope, title, basePath = [], keys, onDidChange }: FieldListProps) {
  const [showDetail, setShowDetail] = useCachedState("fields.showDetail", true);
  const { data: state, isLoading, error, revalidate } = usePromise(loadScopeState, [scope, loadExtensionSchema]);

  const changed = () => {
    revalidate();
    onDidChange?.();
  };

  const rows = state ? listFields(state.schema.schema, state.doc.data, { basePath, keys, merged: state.merged }) : [];
  const readOnly = scope.readOnly;

  async function setValue(row: FieldRow, value: unknown, label: string) {
    if (await commit(scope, [{ path: row.path, value }], label)) changed();
  }

  function renderActions(row: FieldRow, inheritedHint?: string) {
    const name = humanizeKey(row.key);
    const form = (json = false) => (
      <FieldForm
        scope={scope}
        path={row.path}
        editor={row.editor}
        value={row.value}
        inheritedHint={inheritedHint}
        json={json}
        onSaved={changed}
      />
    );
    const current = row.value ?? row.effective;
    return (
      <ActionPanel>
        <ActionPanel.Section>
          {scope.fileKind === "opencode" && row.path.length === 1 && row.key === "model" && (
            <Action.Push
              title="Choose Model"
              icon={Icon.ComputerChip}
              target={<ModelList scope={scope} onDidChange={changed} />}
            />
          )}
          {isNested(row.editor) && (
            <Action.Push
              title={`Open ${name}`}
              icon={Icon.ChevronRight}
              target={nestedView(scope, row.path, row.editor, name, changed)}
            />
          )}
          {!readOnly && row.editor.kind === "boolean" && row.editor.alternatives?.includes("entries") && (
            <Action
              title="Configure Individually…"
              icon={Icon.List}
              onAction={async () => {
                if (await commit(scope, [{ path: row.path, value: {} }], `${name} set up for individual settings`)) {
                  changed();
                }
              }}
            />
          )}
          {!readOnly && row.editor.kind === "boolean" && current === true && (
            <Action title="Disable" icon={Icon.Circle} onAction={() => setValue(row, false, `${name} disabled`)} />
          )}
          {!readOnly && row.editor.kind === "boolean" && current !== true && (
            <Action title="Enable" icon={Icon.CheckCircle} onAction={() => setValue(row, true, `${name} enabled`)} />
          )}
          {!readOnly && !isNested(row.editor) && <Action.Push title="Edit…" icon={Icon.Pencil} target={form()} />}
          {!readOnly && row.editor.kind === "enum" && (
            <ActionPanel.Submenu
              title="Set Value"
              icon={Icon.List}
              shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
            >
              {(row.editor.info.enumValues ?? []).map((option) => (
                <Action
                  key={JSON.stringify(option)}
                  title={previewValue(option)}
                  icon={option === row.value ? Icon.CheckCircle : Icon.Circle}
                  onAction={() => setValue(row, option, `${name} set to ${previewValue(option)}`)}
                />
              ))}
            </ActionPanel.Submenu>
          )}
          {!readOnly && row.editor.kind !== "json" && (
            <Action.Push
              title="Edit as JSON…"
              icon={Icon.Code}
              shortcut={{ modifiers: ["cmd"], key: "j" }}
              target={form(true)}
            />
          )}
          {!readOnly && row.value !== undefined && (
            <Action
              title={row.outdated || row.unknown ? "Remove Key" : "Reset to Default"}
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={() => setValue(row, undefined, `Removed ${name}`)}
            />
          )}
        </ActionPanel.Section>
        <ActionPanel.Section>
          <Action.CopyToClipboard
            title="Copy Value as JSON"
            content={toJsonText(row.value ?? row.effective) || "null"}
            concealed={containsSecret(row.value ?? row.effective, row.path)}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action.CopyToClipboard title="Copy Key Path" content={row.path.join(".")} />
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
        <FileActions scope={scope} onDidChange={changed} />
      </ActionPanel>
    );
  }

  if (error) {
    return <LoadErrorList error={error} isLoading={isLoading} title="Couldn't Read This Config" onRetry={revalidate} />;
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetail && rows.length > 0}
      navigationTitle={readOnly ? `${title} (Read-only)` : title}
      searchBarPlaceholder={`Search ${title} settings`}
    >
      {state?.doc.errors.length ? (
        <List.EmptyView
          icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
          title="This file has syntax errors"
          description="Open it in an editor and fix them first."
        />
      ) : (
        <List.EmptyView icon={Icon.Gear} title="No Settings Here" />
      )}
      {state &&
        !state.doc.errors.length &&
        rows.map((row) => {
          const inherited = inheritance(state, row);
          const inheritedHint =
            row.value === undefined && row.effective !== undefined ? previewValue(row.effective) : undefined;
          const accessories: List.Item.Accessory[] = [];
          if (!showDetail) {
            if (row.unknown) accessories.push({ tag: { value: "Unknown", color: Color.Red } });
            if (row.outdated) accessories.push({ tag: { value: "Outdated", color: Color.Orange } });
            if (inherited && row.value === undefined) {
              accessories.push({ tag: { value: `From ${inherited.label}`, color: Color.SecondaryText } });
            }
            if (inherited?.overridden) {
              accessories.push({ tag: { value: `Overridden`, color: Color.Purple }, tooltip: `By ${inherited.label}` });
            }
            accessories.push({
              text: row.editor.kind === "fields" ? undefined : previewValue(row.value ?? row.effective),
              icon: isNested(row.editor) && row.editor.kind !== "fields" ? Icon.ChevronRight : undefined,
              tooltip: row.info.description,
            });
          }
          return (
            <List.Item
              key={row.key}
              icon={rowIcon(row, Boolean(inherited))}
              title={humanizeKey(row.key)}
              keywords={[row.key, ...(row.info.description?.split(/\s+/).slice(0, 12) ?? [])]}
              accessories={accessories}
              detail={<List.Item.Detail markdown={detailMarkdown(state, row)} />}
              actions={renderActions(row, inheritedHint)}
            />
          );
        })}
    </List>
  );
}
