import { Action, ActionPanel, Alert, confirmAlert, Icon, Keyboard, List } from "@raycast/api";
import { TemplateForm } from "../TemplateForm";
import { useUserTemplates } from "../../hooks/useUserTemplates";
import { BUILT_IN_TEMPLATES, templateHint } from "../../lib/templates/registry";
import { templateIcon } from "../icons";

export function TemplatesView() {
  const { templates, isLoading, store, mutate } = useUserTemplates();
  const refresh = () => void mutate();

  async function remove(id: string, label: string) {
    const ok = await confirmAlert({
      title: `Delete “${label}”?`,
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (ok) await mutate(store.update((list) => list.filter((t) => t.id !== id)));
  }

  const newAction = (
    <Action.Push
      title="New Template"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<TemplateForm onSaved={refresh} />}
    />
  );

  return (
    <List searchBarPlaceholder="Search file templates…" isLoading={isLoading} isShowingDetail>
      <List.EmptyView
        icon={Icon.Document}
        title="No templates of your own yet"
        description="They appear in New File and Quick New File in FileKit Home, next to the built-in types. Press ↵ to create one."
        actions={<ActionPanel>{newAction}</ActionPanel>}
      />
      <List.Section title="Your Templates">
        {templates.map((t) => (
          <List.Item
            key={t.id}
            title={t.label}
            subtitle={templateHint(t)}
            icon={templateIcon(t)}
            accessories={[{ tag: t.category }]}
            detail={<List.Item.Detail markdown={`\`\`\`\n${t.content.slice(0, 3000) || "(empty)"}\n\`\`\``} />}
            actions={
              <ActionPanel>
                <Action.Push title="Edit" icon={Icon.Pencil} target={<TemplateForm initial={t} onSaved={refresh} />} />
                {newAction}
                <Action.Push
                  title="Duplicate"
                  icon={Icon.Duplicate}
                  shortcut={Keyboard.Shortcut.Common.Duplicate}
                  target={
                    <TemplateForm initial={{ ...t, id: undefined, label: `${t.label} Copy` }} onSaved={refresh} />
                  }
                />
                <Action
                  title="Delete"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => remove(t.id, t.label)}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Customize a Built-in Type">
        {BUILT_IN_TEMPLATES.map((t) => (
          <List.Item
            key={t.id}
            title={t.label}
            subtitle={templateHint(t)}
            icon={templateIcon(t)}
            detail={<List.Item.Detail markdown={`\`\`\`\n${t.content || "(empty)"}\n\`\`\``} />}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Copy as New Template"
                  icon={Icon.Plus}
                  target={<TemplateForm initial={{ ...t, id: undefined, label: `My ${t.label}` }} onSaved={refresh} />}
                />
                {newAction}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
