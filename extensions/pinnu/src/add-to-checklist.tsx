import { Action, ActionPanel, Icon, LaunchProps, List, popToRoot, showHUD } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";

import { AddItemsForm } from "./components/add-items-form";
import { noteTitle, noteUrl, progress, type Note } from "./lib/core";
import { pinnu } from "./lib/pinnu";

export default function AddToChecklist(props: LaunchProps<{ arguments: Arguments.AddToChecklist }>) {
  const item = props.arguments.item?.trim();
  const { data, isLoading, revalidate } = usePromise(() => pinnu.notes({ checklists: true }));

  async function add(note: Note) {
    try {
      await pinnu.addToChecklist(note.id, item ?? "");
      await showHUD(`Added to ${noteTitle(note)}`);
      await popToRoot();
    } catch (error) {
      await showFailureToast(error, { title: "Could not add to the checklist" });
    }
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Choose a checklist">
      {!isLoading && (
        <List.EmptyView
          icon={Icon.CheckList}
          title="No Checklists Found"
          description="Create one with Add Note and tick the checklist box."
        />
      )}
      {data?.map((note) => {
        const tasks = progress(note.body);
        return (
          <List.Item
            key={note.id}
            icon={note.pinned ? Icon.Pin : Icon.CheckList}
            title={noteTitle(note)}
            accessories={[{ text: `${tasks.done}/${tasks.total}` }]}
            actions={
              <ActionPanel>
                {item ? (
                  <Action title="Add Item" icon={Icon.Plus} onAction={() => add(note)} />
                ) : (
                  <Action.Push
                    title="Add Items"
                    icon={Icon.Plus}
                    target={<AddItemsForm note={note} onAdded={revalidate} />}
                  />
                )}
                <Action.OpenInBrowser title="Open in Pinnu" url={noteUrl(note.id)} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
