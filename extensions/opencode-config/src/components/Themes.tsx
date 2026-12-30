import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getAt } from "../lib/config-file";
import { loadExtensionSchema } from "../lib/raycast";
import { loadScopeState, Scope } from "../lib/scope";
import { commit } from "./commit";
import { SectionHeader } from "./SectionHeader";
import { useSuggestions } from "./SuggestField";
import { LoadErrorList } from "./LoadErrorList";

const MODES = [
  { value: "system", title: "Follow Terminal" },
  { value: "dark", title: "Dark" },
  { value: "light", title: "Light" },
];

/** Theme picker for the CLI/TUI settings. */
export function ThemeList({ scope, keys, onDidChange }: { scope: Scope; keys: string[]; onDidChange?: () => void }) {
  const { data: state, isLoading, error, revalidate } = usePromise(loadScopeState, [scope, loadExtensionSchema]);
  const { data: themes, isLoading: loadingThemes } = useSuggestions("theme", scope);
  const changed = () => {
    revalidate();
    onDidChange?.();
  };
  const current = state ? getAt(state.doc.data, ["theme", "name"]) : undefined;
  const mode = state ? getAt(state.doc.data, ["theme", "mode"]) : undefined;
  const sections = new Map<string, string[]>();
  for (const t of themes ?? []) sections.set(t.section, [...(sections.get(t.section) ?? []), t.value]);

  async function set(path: string[], value: unknown, message: string) {
    if (await commit(scope, [{ path, value }], message)) changed();
  }

  if (error) {
    return (
      <LoadErrorList
        error={error}
        isLoading={isLoading}
        title="Couldn't Read This Config"
        navigationTitle={"Appearance"}
        onRetry={revalidate}
      />
    );
  }

  return (
    <List isLoading={isLoading || loadingThemes} navigationTitle="Appearance" searchBarPlaceholder="Search themes">
      {state && <SectionHeader state={state} title="Appearance" keys={keys} changed={changed} />}
      {[...sections.entries()].map(([section, names]) => (
        <List.Section key={section} title={section}>
          {names.map((name) => (
            <List.Item
              key={name}
              icon={name === current ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Brush}
              title={name}
              accessories={name === current ? [{ tag: { value: "Current", color: Color.Green } }] : []}
              actions={
                <ActionPanel>
                  {!scope.readOnly && (
                    <Action
                      title="Use Theme"
                      icon={Icon.Brush}
                      onAction={() => set(["theme", "name"], name, `Theme set to ${name}`)}
                    />
                  )}
                  {!scope.readOnly && (
                    <ActionPanel.Submenu
                      title="Color Mode"
                      icon={Icon.Contrast}
                      shortcut={{ modifiers: ["cmd"], key: "m" }}
                    >
                      {MODES.map((m) => (
                        <Action
                          key={m.value}
                          title={m.title}
                          icon={mode === m.value ? Icon.CheckCircle : Icon.Circle}
                          onAction={() => set(["theme", "mode"], m.value, `Color mode: ${m.title}`)}
                        />
                      ))}
                    </ActionPanel.Submenu>
                  )}
                  {!scope.readOnly && current !== undefined && (
                    <Action
                      title="Use Default Theme"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={() => set(["theme", "name"], undefined, "Theme reset to default")}
                    />
                  )}
                  <Action.CopyToClipboard title="Copy Theme Name" content={name} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
