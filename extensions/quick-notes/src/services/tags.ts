// What the tag actions do: the change itself, and what the user is told about it.
import { Alert, Color, confirmAlert, Icon, showToast, Toast } from "@raycast/api";
import { addTag, deleteTags, updateTag } from "../lib/edits";
import type { Tag } from "../lib/types";
import { showFailure } from "./feedback";
import { change, refreshStore } from "./store";

export type TagFormOutcome = "saved" | "taken" | "failed";

/**
 * Saves the tag form: a new tag, or a new name and color for `existing`. `onSaved` is called
 * as soon as the tag is saved, before the user is told about it.
 */
export const submitTagForm = async (
  existing: Tag | undefined,
  values: Tag,
  onSaved: () => void = () => undefined,
): Promise<TagFormOutcome> => {
  try {
    const { result, folder } = change((draft) => {
      if (!existing) {
        return addTag(draft, values);
      }
      const updated = updateTag(draft, existing.name, values);
      // Deleted while its form was open: saving it brings it back
      return updated === "gone" ? addTag(draft, values) : updated;
    });
    if (result === "taken") {
      return "taken";
    }
    onSaved();
    await showToast({
      style: Toast.Style.Success,
      title: existing ? "Tag Updated" : "Tag Saved",
      message: await folder,
    });
    return "saved";
  } catch (error) {
    await showFailure("Tag Not Saved", error);
    return "failed";
  }
};

export const deleteTag = async (name: string): Promise<void> => {
  const confirmed = await confirmAlert({
    icon: { source: Icon.Trash, tintColor: Color.Red },
    title: `Delete tag "${name}"?`,
    message: "This tag will be removed from all notes.",
    primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) {
    return;
  }
  try {
    const { folder } = change((draft) => deleteTags(draft, [name]));
    await showToast({ style: Toast.Style.Success, title: "Tag Deleted", message: await folder });
  } catch (error) {
    await showFailure("Tag Not Deleted", error);
  }
};

export const deleteAllTags = async (): Promise<void> => {
  const count = refreshStore().tags.length;
  if (count === 0) {
    return;
  }
  const confirmed = await confirmAlert({
    icon: { source: Icon.Trash, tintColor: Color.Red },
    title: "Delete all tags?",
    message: `This will delete all ${count} tags and remove them from all notes.`,
    primaryAction: { title: "Delete All", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) {
    return;
  }
  try {
    const { folder } = change((draft) =>
      deleteTags(
        draft,
        draft.tags.map((tag) => tag.name),
      ),
    );
    await showToast({ style: Toast.Style.Success, title: "Deleted All Tags", message: await folder });
  } catch (error) {
    await showFailure("Tags Not Deleted", error);
  }
};
