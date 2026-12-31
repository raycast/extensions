import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { groupForKey } from "../lib/migrations";
import { loadExtensionSchema } from "../lib/raycast";
import { loadScopeState, Scope, scopeDisplayName } from "../lib/scope";
import { commit } from "./commit";
import { MigrationPreview } from "./MigrationPreview";
import { LoadErrorList } from "./LoadErrorList";

/** Every outdated key in one file, with migration actions. */
export function OutdatedList({ scope, onDidChange }: { scope: Scope; onDidChange?: () => void }) {
  const { data: state, isLoading, error, revalidate } = usePromise(loadScopeState, [scope, loadExtensionSchema]);
  const changed = () => {
    revalidate();
    onDidChange?.();
  };
  const outdated = state?.health.outdated ?? [];

  const migrateAll = (
    <Action.Push
      title="Migrate All…"
      icon={Icon.Wand}
      shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
      target={<MigrationPreview scope={scope} onDidChange={changed} />}
    />
  );

  if (error) {
    return <LoadErrorList error={error} isLoading={isLoading} title="Couldn't Read This Config" onRetry={revalidate} />;
  }

  return (
    <List isLoading={isLoading} navigationTitle={`Outdated in ${scopeDisplayName(scope)}`}>
      <List.EmptyView
        icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
        title="Nothing Outdated"
        description="This file only uses current OpenCode V2 settings."
      />
      {outdated.map((usage) => {
        const group = groupForKey(String(usage.path[0]));
        return (
          <List.Item
            key={usage.label}
            icon={{ source: Icon.Warning, tintColor: Color.Orange }}
            title={usage.label}
            subtitle={usage.replacement ? `→ ${usage.replacement}` : "No direct replacement"}
            accessories={group ? [{ tag: { value: "Auto-Migrate", color: Color.Green } }] : [{ tag: "Manual" }]}
            actions={
              <ActionPanel>
                {group && !scope.readOnly && (
                  <Action.Push
                    title="Review Migration…"
                    icon={Icon.Wand}
                    target={<MigrationPreview scope={scope} groups={[group.id]} onDidChange={changed} />}
                  />
                )}
                {!scope.readOnly && migrateAll}
                {!scope.readOnly && (
                  <Action
                    title="Remove Key"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={async () => {
                      if (await commit(scope, [{ path: usage.path, value: undefined }], `Removed ${usage.label}`))
                        changed();
                    }}
                  />
                )}
                <Action.CopyToClipboard title="Copy Key Path" content={usage.label} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
