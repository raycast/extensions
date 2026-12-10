import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { unknownTopLevelKeys } from "../lib/fields";
import { loadExtensionSchema } from "../lib/raycast";
import { loadScopeState, Scope, scopeFileLabel, ScopeState } from "../lib/scope";
import { SectionDef, sectionsFor } from "../lib/sections";
import { FieldList } from "./FieldList";
import { FileActions } from "./FileActions";
import { MigrationPreview } from "./MigrationPreview";
import { ModelList } from "./ModelList";
import { OutdatedList } from "./OutdatedList";
import { SavePresetForm } from "./PresetForms";
import { PresetList } from "./PresetList";
import { sectionView } from "./routes";
import { LoadErrorList } from "./LoadErrorList";

function sectionIcon(section: SectionDef) {
  return (Icon as Record<string, Icon>)[section.icon] ?? Icon.Gear;
}

/** The default model, one press away instead of inside General. */
function DefaultModelItem({ state, scope, onDidChange }: { state: ScopeState; scope: Scope; onDidChange: () => void }) {
  const own = typeof state.doc.data.model === "string" ? state.doc.data.model : undefined;
  const merged = state.merged?.value.model;
  const effective = own ?? (typeof merged === "string" ? merged : undefined);
  const accessories: List.Item.Accessory[] = effective
    ? [
        {
          tag: { value: effective, color: own ? Color.Blue : Color.SecondaryText },
          tooltip: own ? "Set in this file" : "Inherited from another config file",
        },
      ]
    : [{ text: "Not set" }];
  return (
    <List.Item
      icon={Icon.ComputerChip}
      title="Default Model"
      subtitle={own || !effective ? undefined : "Inherited"}
      keywords={["model", "provider", "llm"]}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action.Push
            title="Choose Default Model"
            icon={Icon.ComputerChip}
            target={<ModelList scope={scope} onDidChange={onDidChange} />}
          />
          <FileActions scope={scope} onDidChange={onDidChange} />
        </ActionPanel>
      }
    />
  );
}

export function SectionList({ scope, onDidChange }: { scope: Scope; onDidChange?: () => void }) {
  const { data: state, isLoading, error, revalidate } = usePromise(loadScopeState, [scope, loadExtensionSchema]);
  const changed = () => {
    revalidate();
    onDidChange?.();
  };

  const title = scope.projectDir ? `${scope.title} · ${scopeFileLabel(scope)}` : scope.title;
  const sections: SectionDef[] = state ? sectionsFor(scope.fileKind, state.schema.schema) : [];
  const unknown = state ? unknownTopLevelKeys(state.schema.schema, state.doc.data).filter((k) => k !== "$schema") : [];
  if (unknown.length > 0) {
    sections.push({
      id: "unknown",
      title: "Unknown Settings",
      description: "Keys OpenCode's schema doesn't recognize",
      icon: "QuestionMarkCircle",
      keys: unknown,
    });
  }

  if (error) {
    return <LoadErrorList error={error} isLoading={isLoading} title="Couldn't Read This Config" onRetry={revalidate} />;
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={scope.readOnly ? `${title} (Read-only)` : title}
      searchBarPlaceholder="Search sections"
    >
      {state?.doc.errors.length ? (
        <List.EmptyView
          icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
          title="This file has syntax errors"
          description={`${state.doc.errors[0].message} at offset ${state.doc.errors[0].offset}. Open the file in an editor to fix it.`}
          actions={
            <ActionPanel>
              <FileActions scope={scope} onDidChange={changed} />
            </ActionPanel>
          }
        />
      ) : null}
      {state && !state.doc.errors.length && state.health.outdated.length > 0 && (
        <List.Section title="Needs Attention">
          <List.Item
            icon={{ source: Icon.Warning, tintColor: Color.Orange }}
            title="Outdated Settings"
            subtitle="Keys renamed or removed in OpenCode V2"
            accessories={[{ tag: { value: `${state.health.outdated.length} Outdated`, color: Color.Orange } }]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Show Outdated Settings"
                  icon={Icon.Warning}
                  target={<OutdatedList scope={scope} onDidChange={changed} />}
                />
                {!scope.readOnly && (
                  <Action.Push
                    title="Migrate All…"
                    icon={Icon.Wand}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
                    target={<MigrationPreview scope={scope} onDidChange={changed} />}
                  />
                )}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {state && !state.doc.errors.length && scope.fileKind === "opencode" && (
        <List.Section title="Model">
          <DefaultModelItem state={state} scope={scope} onDidChange={changed} />
        </List.Section>
      )}
      {state &&
        !state.doc.errors.length &&
        sections.map((section) => {
          const setCount = section.keys.filter((k) => state.doc.data[k] !== undefined).length;
          const outdated = state.health.outdated.filter((u) => section.keys.includes(String(u.path[0]))).length;
          const accessories: List.Item.Accessory[] = [];
          if (section.id === "unknown") accessories.push({ tag: { value: "Unknown", color: Color.Red } });
          if (outdated > 0) accessories.push({ tag: { value: `${outdated} Outdated`, color: Color.Orange } });
          if (setCount > 0) accessories.push({ text: `${setCount} set` });
          return (
            <List.Item
              key={section.id}
              icon={sectionIcon(section)}
              title={section.title}
              subtitle={section.description}
              keywords={section.keys}
              accessories={accessories}
              actions={
                <ActionPanel>
                  <Action.Push
                    title={`Open ${section.title}`}
                    icon={Icon.ChevronRight}
                    target={
                      sectionView(scope, section.id, section.keys, changed) ?? (
                        <FieldList scope={scope} title={section.title} keys={section.keys} onDidChange={changed} />
                      )
                    }
                  />
                  {sectionView(scope, section.id, section.keys, changed) && (
                    <Action.Push
                      title="All Settings in Section"
                      icon={Icon.Gear}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
                      target={
                        <FieldList scope={scope} title={section.title} keys={section.keys} onDidChange={changed} />
                      }
                    />
                  )}
                  {!scope.readOnly && (
                    <Action.Push
                      title="Apply Preset…"
                      icon={Icon.Layers}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                      target={<PresetList scope={scope} onDidChange={changed} />}
                    />
                  )}
                  {state.scope.exists && (
                    <Action.Push
                      title="Save as Preset…"
                      icon={Icon.SaveDocument}
                      shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
                      target={<SavePresetForm scope={scope} />}
                    />
                  )}
                  <Action
                    title="Reload"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={revalidate}
                  />
                  <FileActions scope={scope} onDidChange={changed} />
                </ActionPanel>
              }
            />
          );
        })}
    </List>
  );
}
