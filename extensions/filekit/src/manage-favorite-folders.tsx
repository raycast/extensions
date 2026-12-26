import { Action, ActionPanel, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename } from "node:path";
import { useMemo } from "react";
import { tildePath } from "./lib/actions/paths";
import {
  addFavorite,
  createDestinationsStore,
  moveFavorite,
  removeFavorite,
  type FavoriteFolder,
} from "./lib/destinations";
import { raycastStorage } from "./lib/storage/kv";

function FavoriteForm({ initial, onSave }: { initial?: FavoriteFolder; onSave: (f: FavoriteFolder) => Promise<void> }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle={initial ? "Edit Favorite Folder" : "Add Favorite Folder"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save"
            onSubmit={async (values: { folder: string[]; name: string }) => {
              const path = values.folder[0];
              if (!path) {
                return;
              }
              await onSave({ path, ...(values.name.trim() ? { name: values.name.trim() } : {}) });
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="folder"
        title="Folder"
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
        defaultValue={initial ? [initial.path] : undefined}
      />
      <Form.TextField id="name" title="Display Name" placeholder="Optional" defaultValue={initial?.name ?? ""} />
    </Form>
  );
}

export default function Command() {
  const store = useMemo(() => createDestinationsStore(raycastStorage), []);
  const { data, isLoading, mutate } = usePromise(() => store.read());
  const favorites = data?.favorites ?? [];

  const save = (previous?: string) => async (f: FavoriteFolder) => {
    await mutate(store.update((d) => addFavorite(previous ? removeFavorite(d, previous) : d, f)));
  };

  return (
    <List
      searchBarPlaceholder="Search favorite folders…"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.Push title="Add Favorite Folder" icon={Icon.Plus} target={<FavoriteForm onSave={save()} />} />
        </ActionPanel>
      }
    >
      <List.EmptyView
        icon={Icon.Star}
        title="No favorite folders yet"
        description="They appear first in Copy To and Move To. Press ↵ to add one."
        actions={
          <ActionPanel>
            <Action.Push title="Add Favorite Folder" icon={Icon.Plus} target={<FavoriteForm onSave={save()} />} />
          </ActionPanel>
        }
      />
      {favorites.map((f, i) => (
        <List.Item
          key={f.path}
          title={f.name ?? basename(f.path)}
          subtitle={tildePath(f.path)}
          icon={Icon.Folder}
          actions={
            <ActionPanel>
              <Action.Push
                title="Edit"
                icon={Icon.Pencil}
                target={<FavoriteForm initial={f} onSave={save(f.path)} />}
              />
              <Action.Push
                title="Add Favorite Folder"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                target={<FavoriteForm onSave={save()} />}
              />
              {i > 0 && (
                <Action
                  title="Move Earlier"
                  icon={Icon.ArrowUp}
                  shortcut={{ modifiers: ["cmd", "opt"], key: "arrowUp" }}
                  onAction={() => mutate(store.update((d) => moveFavorite(d, f.path, -1)))}
                />
              )}
              {i < favorites.length - 1 && (
                <Action
                  title="Move Later"
                  icon={Icon.ArrowDown}
                  shortcut={{ modifiers: ["cmd", "opt"], key: "arrowDown" }}
                  onAction={() => mutate(store.update((d) => moveFavorite(d, f.path, 1)))}
                />
              )}
              <Action.ShowInFinder path={f.path} />
              <Action
                title="Remove"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={{ modifiers: ["ctrl"], key: "x" }}
                onAction={() => mutate(store.update((d) => removeFavorite(d, f.path)))}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
