import { LaunchProps, PopToRootType, showHUD, showToast, Toast } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { useRef } from "react";
import { Note, request } from "./api";
import NoteForm, { NoteValues } from "./components/NoteForm";

export default function Command(props: LaunchProps<{ arguments: Arguments.AddNote }>) {
  // One key per form, so pressing Save twice makes one note.
  const idempotencyKey = useRef(randomUUID());

  async function create(values: NoteValues) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Adding note…" });
    try {
      await request<Note>("POST", "/notes", {
        idempotencyKey: idempotencyKey.current,
        body: {
          ...(values.title ? { title: values.title } : {}),
          ...(values.body.trim() ? { body: values.body } : {}),
          ...(values.parentId ? { parentId: values.parentId } : {}),
          ...(values.tags.length ? { tags: values.tags } : {}),
        },
      });
      await toast.hide();
      await showHUD("Note added", { popToRootType: PopToRootType.Immediate });
      return true;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't add the note";
      toast.message = error instanceof Error ? error.message : String(error);
      return false;
    }
  }

  return (
    <NoteForm
      navigationTitle="Add Note"
      submitTitle="Add Note"
      initial={{ body: props.arguments.text ?? props.fallbackText ?? "" }}
      onSubmit={create}
    />
  );
}
