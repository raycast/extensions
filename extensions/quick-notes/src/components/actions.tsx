import { Action, ActionPanel, AI, Color, environment, Icon, Keyboard } from "@raycast/api";
import { createDeeplink } from "@raycast/utils";
import { noteDeeplink } from "../lib/links";
import { sortTitles } from "../lib/listing";
import type { Sort } from "../lib/listing";
import { shortcuts } from "../lib/shortcuts";
import type { Note, Tag } from "../lib/types";
import {
  clearNoteSummary,
  copyNote,
  deleteAllNotes,
  deleteNote,
  duplicateNote,
  openNoteExternally,
  summarizeNote,
  toggleNoteTag,
  togglePinNote,
} from "../services/notes";
import { suggestTitle } from "../services/suggestions";
import { syncFromList } from "../services/sync";
import { getTintColor } from "../utils/utils";
import CreateEditNoteForm from "./createEditNoteForm";
import CreateEditTagForm from "./createEditTagForm";
import NoteDetail from "./noteDetail";
import RestoreBackup from "./restoreBackup";
import SuggestTags from "./suggestTags";

/** What the actions need from the list they are shown in. */
export interface ViewControls {
  tags: Tag[];
  sort: Sort;
  onSort: (sort: Sort) => void;
  onToggleInfo: () => void;
}

const sortIcons: Record<Sort, Icon> = {
  created: Icon.Clock,
  updated: Icon.Pencil,
  alphabetical: Icon.Text,
  tags: Icon.Tag,
};

// The same link to View Notes serves every note; it is worked out once, since that means reading the manifest
let viewNotesLink: string | undefined;
const linkTo = (note: Note): string => {
  if (viewNotesLink === undefined) {
    try {
      viewNotesLink = createDeeplink({ command: "index" });
    } catch {
      viewNotesLink = "raycast://extensions/biknandy/quick-notes/index";
    }
  }
  return noteDeeplink(viewNotesLink, note.id);
};

const newNoteAction = (
  <Action.Push
    title="New Note"
    icon={{ source: Icon.PlusSquare, tintColor: getTintColor("green") }}
    target={<CreateEditNoteForm isDraft navigationTitle="Create Note" />}
    shortcut={Keyboard.Shortcut.Common.New}
  />
);

const syncAction = (
  <Action
    title="Sync Now"
    icon={{ source: Icon.ArrowClockwise, tintColor: getTintColor("indigo") }}
    shortcut={Keyboard.Shortcut.Common.Refresh}
    onAction={syncFromList}
  />
);

const restoreAction = (
  <Action.Push
    title="Restore Backup…"
    icon={{ source: Icon.ArrowCounterClockwise, tintColor: getTintColor("indigo") }}
    target={<RestoreBackup />}
  />
);

/** The actions of View Notes. An empty list has no note: make one, sync with the folder, or restore a backup. */
const Actions = ({ note, tags, sort, onSort, onToggleInfo }: { note?: Note } & ViewControls) => {
  if (!note) {
    return (
      <ActionPanel>
        {newNoteAction}
        {syncAction}
        {restoreAction}
      </ActionPanel>
    );
  }

  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action.Push
          title="Edit Note"
          icon={{ source: Icon.Pencil, tintColor: getTintColor("sky") }}
          target={
            <CreateEditNoteForm
              note={note}
              isDraft={note.is_draft}
              navigationTitle={note.is_draft ? "Create Note" : "Edit Note"}
            />
          }
          shortcut={Keyboard.Shortcut.Common.Edit}
        />
        <Action
          title="Copy Note"
          icon={{ source: Icon.CopyClipboard, tintColor: getTintColor("turquoise") }}
          shortcut={Keyboard.Shortcut.Common.Copy}
          onAction={() => copyNote(note)}
        />
        <Action
          title="Open Note Externally"
          icon={{ source: Icon.Folder, tintColor: getTintColor("turquoise") }}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => openNoteExternally(note)}
        />
        <Action.Push
          title="Show Full Note"
          icon={{ source: Icon.Eye, tintColor: getTintColor("turquoise") }}
          shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
          target={<NoteDetail note={note} />}
        />
        {newNoteAction}
        <Action
          title="Duplicate Note"
          icon={{ source: Icon.Duplicate, tintColor: getTintColor("green") }}
          shortcut={Keyboard.Shortcut.Common.Duplicate}
          onAction={() => duplicateNote(note)}
        />
        <Action
          title={note.pinned ? "Unpin Note" : "Pin Note"}
          icon={{ source: note.pinned ? Icon.PinDisabled : Icon.Pin, tintColor: getTintColor("amber") }}
          shortcut={Keyboard.Shortcut.Common.Pin}
          onAction={() => togglePinNote(note)}
        />
        <Action.CreateQuicklink title="Create Quicklink to Note" quicklink={{ name: note.title, link: linkTo(note) }} />
        <Action
          title="Delete Note"
          icon={{ source: Icon.Trash, tintColor: getTintColor("red") }}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={() => deleteNote(note)}
        />
        <Action
          title="Delete All Notes"
          icon={{ source: Icon.Trash, tintColor: getTintColor("red") }}
          shortcut={Keyboard.Shortcut.Common.RemoveAll}
          onAction={deleteAllNotes}
        />
      </ActionPanel.Section>
      {environment.canAccess(AI) && (
        <ActionPanel.Section>
          <Action
            title="Summarize with AI"
            icon={{ source: Icon.SpeechBubbleActive, tintColor: getTintColor("sky") }}
            onAction={() => summarizeNote(note)}
            shortcut={shortcuts.summarize}
          />
          <Action
            title="Clear AI Summary"
            icon={{ source: Icon.MinusCircle, tintColor: getTintColor("sky") }}
            onAction={() => clearNoteSummary(note)}
            shortcut={shortcuts.clearSummary}
          />
          <Action.Push
            title="Suggest Tags with AI"
            icon={{ source: Icon.Tag, tintColor: getTintColor("sky") }}
            target={<SuggestTags note={note} />}
          />
          <Action
            title="Suggest Title with AI"
            icon={{ source: Icon.Text, tintColor: getTintColor("sky") }}
            onAction={() => suggestTitle(note)}
          />
        </ActionPanel.Section>
      )}
      <ActionPanel.Section>
        {tags.length > 0 ? (
          <ActionPanel.Submenu
            title="Apply / Remove Tag"
            icon={{ source: Icon.Tag, tintColor: getTintColor("turquoise") }}
            shortcut={shortcuts.toggleTag}
          >
            {tags.map((tag, index) => (
              <Action
                key={`${index}:${tag.name}`}
                icon={{ source: "dot.png", tintColor: getTintColor(tag.color) ?? "blue" }}
                title={tag.name}
                onAction={() => toggleNoteTag(note, tag.name)}
              />
            ))}
          </ActionPanel.Submenu>
        ) : undefined}
        <Action.Push
          title="New Tag"
          icon={{ source: Icon.PlusSquare, tintColor: getTintColor("turquoise") }}
          target={<CreateEditTagForm />}
          shortcut={shortcuts.newTag}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Toggle Info Panel"
          icon={{ source: Icon.AppWindowSidebarRight, tintColor: getTintColor("indigo") }}
          onAction={onToggleInfo}
          shortcut={shortcuts.toggleInfo}
        />
        <ActionPanel.Submenu
          title="Sort"
          icon={{ source: Icon.Filter, tintColor: getTintColor("indigo") }}
          shortcut={Keyboard.Shortcut.Common.Save}
        >
          {(Object.keys(sortTitles) as Sort[]).map((key) => (
            <Action
              key={key}
              icon={{ source: sortIcons[key], tintColor: key === sort ? Color.Green : undefined }}
              title={sortTitles[key]}
              onAction={() => onSort(key)}
            />
          ))}
        </ActionPanel.Submenu>
        {syncAction}
        {restoreAction}
      </ActionPanel.Section>
    </ActionPanel>
  );
};

export default Actions;
