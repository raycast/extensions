import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useMemo } from "react";
import { useStore } from "../hooks/useStore";
import { deleteAllTags, deleteTag } from "../services/tags";
import { getTintColor, isMacOS } from "../utils/utils";
import CreateEditTagForm from "./createEditTagForm";

const createTagAction = (
  <Action.Push
    title="Create Tag"
    icon={{ source: Icon.PlusSquare, tintColor: getTintColor("green") }}
    target={<CreateEditTagForm />}
    shortcut={Keyboard.Shortcut.Common.New}
  />
);

const TagsList = () => {
  const { notes, tags } = useStore();

  const rows = useMemo(() => {
    const counts = new Map<string, number>();
    for (const note of notes) {
      for (const name of new Set(note.tags)) {
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
    const listed = new Set<string>();
    return tags.map((tag, index) => {
      // Two tags with one name should not happen, but a list item needs an id of its own
      const id = listed.has(tag.name) ? `${tag.name}#${index}` : tag.name;
      listed.add(tag.name);
      return { id, tag, count: counts.get(tag.name) ?? 0 };
    });
  }, [notes, tags]);

  return (
    <List searchBarPlaceholder="Search Tags">
      {rows.length > 0 ? (
        <List.Section title={`${rows.length} tag${rows.length === 1 ? "" : "s"}`}>
          {rows.map(({ id, tag, count }) => (
            <List.Item
              key={id}
              id={id}
              title={tag.name}
              icon={{ source: "dot.png", tintColor: getTintColor(tag.color) }}
              accessories={[{ text: `${count} note${count === 1 ? "" : "s"}` }]}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Edit Tag"
                    icon={{ source: Icon.Pencil, tintColor: getTintColor("sky") }}
                    target={<CreateEditTagForm tag={tag} />}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                  />
                  {createTagAction}
                  <Action
                    title="Delete Tag"
                    icon={{ source: Icon.Trash, tintColor: getTintColor("red") }}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => deleteTag(tag.name)}
                  />
                  <Action
                    title="Delete All Tags"
                    icon={{ source: Icon.Trash, tintColor: getTintColor("red") }}
                    shortcut={Keyboard.Shortcut.Common.RemoveAll}
                    onAction={deleteAllTags}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : (
        <List.EmptyView
          title={`${isMacOS ? "⌘ + N" : "Ctrl + N"} to create a new tag`}
          actions={<ActionPanel>{createTagAction}</ActionPanel>}
        />
      )}
    </List>
  );
};

export default TagsList;
