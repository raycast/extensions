import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { format } from "date-fns";
import { useStore } from "../hooks/useStore";
import { DATE_FORMAT, fullNoteMarkdown } from "../lib/listing";
import type { Note } from "../lib/types";
import { wordCountOf } from "../lib/words";
import { copyNote, openNoteExternally } from "../services/notes";
import { getTintColor } from "../utils/utils";
import CreateEditNoteForm from "./createEditNoteForm";

export default function NoteDetail({ note }: { note: Note }) {
  const { notes, tags } = useStore();
  // The note as it is now: it can be edited from here, and by a sync or Raycast AI meanwhile
  const current = notes.find((candidate) => candidate.id === note.id) ?? note;
  const tagColors = new Map(tags.map((tag) => [tag.name, tag.color]));

  return (
    <Detail
      navigationTitle={current.title}
      markdown={fullNoteMarkdown(current)}
      metadata={
        <Detail.Metadata>
          {current.tags.length > 0 && (
            <Detail.Metadata.TagList title="Tags">
              {current.tags.map((tag, index) => (
                <Detail.Metadata.TagList.Item
                  key={`${index}:${tag}`}
                  text={tag}
                  color={getTintColor(tagColors.get(tag))}
                />
              ))}
            </Detail.Metadata.TagList>
          )}
          <Detail.Metadata.Label title="Word Count" text={`${wordCountOf(current)}`} />
          <Detail.Metadata.Label title="Created At" text={format(new Date(current.createdAt), DATE_FORMAT)} />
          <Detail.Metadata.Label title="Updated At" text={format(new Date(current.updatedAt), DATE_FORMAT)} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.Push
            title="Edit Note"
            icon={{ source: Icon.Pencil, tintColor: getTintColor("sky") }}
            target={
              <CreateEditNoteForm
                note={current}
                isDraft={current.is_draft}
                navigationTitle={current.is_draft ? "Create Note" : "Edit Note"}
              />
            }
            shortcut={Keyboard.Shortcut.Common.Edit}
          />
          <Action
            title="Copy Note"
            icon={{ source: Icon.CopyClipboard, tintColor: getTintColor("turquoise") }}
            shortcut={Keyboard.Shortcut.Common.Copy}
            onAction={() => copyNote(current)}
          />
          <Action
            title="Open Note Externally"
            icon={{ source: Icon.Folder, tintColor: getTintColor("turquoise") }}
            shortcut={Keyboard.Shortcut.Common.Open}
            onAction={() => openNoteExternally(current)}
          />
        </ActionPanel>
      }
    />
  );
}
