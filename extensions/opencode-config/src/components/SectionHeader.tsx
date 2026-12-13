import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import type { ScopeState } from "../lib/scope";
import { FieldList } from "./FieldList";
import { MigrationPreview } from "./MigrationPreview";
import { OutdatedList } from "./OutdatedList";

/**
 * Items shown above a dedicated list (servers, providers, agents…): outdated keys of the section
 * and the section's other settings, so nothing is hidden by the shortcut into the list.
 */
export function SectionHeader({
  state,
  title,
  keys,
  changed,
}: {
  state: ScopeState;
  title: string;
  keys: string[];
  changed: () => void;
}) {
  const scope = state.scope;
  const outdated = state.health.outdated.filter((u) => keys.includes(String(u.path[0])));
  return (
    <List.Section title="Section">
      {outdated.length > 0 && (
        <List.Item
          icon={{ source: Icon.Warning, tintColor: Color.Orange }}
          title="Outdated Settings"
          subtitle={outdated.map((u) => u.label).join(", ")}
          accessories={[{ tag: { value: `${outdated.length} Outdated`, color: Color.Orange } }]}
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
      )}
      <List.Item
        icon={Icon.Gear}
        title={`All ${title} Settings`}
        subtitle={keys.join(", ")}
        actions={
          <ActionPanel>
            <Action.Push
              title="Open Settings"
              icon={Icon.Gear}
              target={<FieldList scope={scope} title={title} keys={keys} onDidChange={changed} />}
            />
          </ActionPanel>
        }
      />
    </List.Section>
  );
}
