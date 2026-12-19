import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getAt, JsonPath } from "../lib/config-file";
import { inheritedItems, moveItem, replaceItem } from "../lib/entries";
import { loadExtensionSchema } from "../lib/raycast";
import { childSchema, schemaAt } from "../lib/schema";
import { layerLabel, loadScopeState, Scope, ScopeState } from "../lib/scope";
import { Editor, editorFor, previewValue, toJsonText } from "../lib/values";
import { commit } from "./commit";
import { FieldForm } from "./FieldForm";
import { FileActions } from "./FileActions";
import { containsSecret } from "../lib/secrets";
import { LoadErrorList } from "./LoadErrorList";

export interface ItemListProps {
  scope: Scope;
  path: JsonPath;
  title: string;
  noun?: string;
  onDidChange?: () => void;
}

export function itemTitle(item: unknown): string {
  if (typeof item === "string") return item;
  if (Array.isArray(item) && typeof item[0] === "string") return item[0];
  if (item && typeof item === "object") {
    const object = item as Record<string, unknown>;
    for (const key of ["package", "name", "path", "url", "id"]) {
      if (typeof object[key] === "string") return object[key] as string;
    }
  }
  return previewValue(item);
}

function ownList(state: ScopeState, path: JsonPath): unknown[] {
  const value = getAt(state.doc.data, path);
  return Array.isArray(value) ? value : [];
}

/** Ordered lists (plugins, skill sources…). The whole list is written back on every change. */
export function ItemList({ scope, path, title, noun = "Item", onDidChange }: ItemListProps) {
  const { data: state, isLoading, error, revalidate } = usePromise(loadScopeState, [scope, loadExtensionSchema]);
  const changed = () => {
    revalidate();
    onDidChange?.();
  };
  const readOnly = scope.readOnly;
  const items = state ? ownList(state, path) : [];
  const inherited = state
    ? inheritedItems(
        path,
        state.layerDocs.map(({ layer, data }) => ({ id: layer.id, data })),
        scope.id,
      )
    : [];

  const save = async (next: unknown[], message: string) => {
    const ok = await commit(scope, [{ path, value: next.length ? next : undefined }], message);
    if (ok) changed();
    return ok;
  };

  function itemEditor(current: ScopeState, item: unknown): Editor | undefined {
    const schema = current.schema.schema;
    const node = childSchema(schema, schemaAt(schema, path, current.doc.data) ?? schemaAt(schema, path), 0);
    return node ? editorFor(schema, node, item) : undefined;
  }

  function form(current: ScopeState, index: number, item: unknown) {
    const editor = itemEditor(current, item);
    if (!editor) return undefined;
    const isNew = index >= items.length;
    return (
      <FieldForm
        scope={scope}
        path={[...path, index]}
        editor={editor}
        value={item}
        title={isNew ? `Add ${noun}` : `Edit ${noun}`}
        json={editor.kind === "fields" || editor.kind === "entries"}
        onSubmitValue={(value) =>
          save(
            replaceItem(ownList(current, path), index, value),
            value === undefined ? `Removed ${noun.toLowerCase()}` : isNew ? `Added ${itemTitle(value)}` : "Saved",
          )
        }
      />
    );
  }

  if (error) {
    return <LoadErrorList error={error} isLoading={isLoading} title="Couldn't Read This Config" onRetry={revalidate} />;
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={readOnly ? `${title} (Read-only)` : title}
      searchBarPlaceholder={`Search ${title}`}
    >
      <List.EmptyView
        icon={Icon.List}
        title={`No ${title}`}
        description={readOnly ? undefined : "Press ⌘N to add one."}
        actions={
          state && !readOnly ? (
            <ActionPanel>
              <Action.Push
                title={`Add ${noun}…`}
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                target={form(state, items.length, undefined)}
              />
            </ActionPanel>
          ) : undefined
        }
      />
      {state && (
        <>
          <List.Section title="In This File" subtitle={items.length ? String(items.length) : undefined}>
            {items.map((item, index) => (
              <List.Item
                key={`${index}:${JSON.stringify(item)}`}
                icon={{ source: Icon.Dot, tintColor: Color.Blue }}
                title={itemTitle(item)}
                subtitle={typeof item === "string" ? undefined : previewValue(item)}
                accessories={[{ text: `#${index + 1}` }]}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      {!readOnly && (
                        <Action.Push title={`Edit ${noun}`} icon={Icon.Pencil} target={form(state, index, item)} />
                      )}
                      {!readOnly && index > 0 && (
                        <Action
                          title="Move Earlier"
                          icon={Icon.ArrowUp}
                          shortcut={Keyboard.Shortcut.Common.MoveUp}
                          onAction={() => save(moveItem(items, index, -1), "Moved up")}
                        />
                      )}
                      {!readOnly && index < items.length - 1 && (
                        <Action
                          title="Move Later"
                          icon={Icon.ArrowDown}
                          shortcut={Keyboard.Shortcut.Common.MoveDown}
                          onAction={() => save(moveItem(items, index, 1), "Moved down")}
                        />
                      )}
                      {!readOnly && (
                        <Action
                          title={`Remove ${noun}`}
                          icon={Icon.Trash}
                          style={Action.Style.Destructive}
                          shortcut={Keyboard.Shortcut.Common.Remove}
                          onAction={() => save(replaceItem(items, index, undefined), `Removed ${itemTitle(item)}`)}
                        />
                      )}
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      {!readOnly && (
                        <Action.Push
                          title={`Add ${noun}…`}
                          icon={Icon.Plus}
                          shortcut={Keyboard.Shortcut.Common.New}
                          target={form(state, items.length, undefined)}
                        />
                      )}
                      <Action.CopyToClipboard
                        title="Copy as JSON"
                        content={toJsonText(item)}
                        concealed={containsSecret(item, [...path, index])}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    </ActionPanel.Section>
                    <FileActions scope={scope} onDidChange={changed} />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
          {inherited.length > 0 && (
            <List.Section title="From Other Files" subtitle="Combined with this list">
              {inherited.map(({ source, item }, index) => {
                const layer = state.layers.find((l) => l.id === source);
                return (
                  <List.Item
                    key={`inherited:${index}`}
                    icon={{ source: Icon.Dot, tintColor: Color.SecondaryText }}
                    title={itemTitle(item)}
                    accessories={
                      layer ? [{ tag: { value: `From ${layerLabel(layer)}`, color: Color.SecondaryText } }] : []
                    }
                    actions={
                      <ActionPanel>
                        <Action.CopyToClipboard
                          title="Copy as JSON"
                          content={toJsonText(item)}
                          concealed={containsSecret(item, [...path, index])}
                        />
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          )}
          {!readOnly && items.length > 0 && (
            <List.Section>
              <List.Item
                icon={Icon.Plus}
                title={`Add ${noun}…`}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title={`Add ${noun}…`}
                      icon={Icon.Plus}
                      target={form(state, items.length, undefined)}
                    />
                  </ActionPanel>
                }
              />
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
