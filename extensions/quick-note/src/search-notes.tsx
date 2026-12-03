import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { runAppleScript } from "run-applescript";
import { useEffect, useState } from "react";
import { Note, NoteListItem } from "./note-list-item";
import { escaped, isQuickNoteInstalled, quickNoteAppStoreUrl } from "./utils";

type Folder = {
  id: string;
  name: string;
};

export default function Command() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [searchText, setSearchText] = useState("");
  const [isLoading, setIsLoading] = useState(true); // starts true
  const [isInstalled, setIsInstalled] = useState<boolean>(); // undefined until checked

  useEffect(() => {
    isQuickNoteInstalled().then(setIsInstalled);
  }, []);

  useEffect(() => {
    if (!isInstalled) return;
    let cancelled = false;

    async function fetchNotes() {
      if (searchText === "") {
        setNotes([]);
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      try {
        const foldersResult = await runAppleScript('tell application "Quick Note" to get json of every folder');
        if (cancelled) return;
        setFolders(JSON.parse("[" + foldersResult + "]"));

        const notesResult = await runAppleScript(`
          tell application "Quick Note"
            set results to search "${escaped(searchText)}"

            if (count of results) = 0 then
              return "[]"
            end if

            set result to ""
            repeat with n in results
              set result to result & "," & (json of n)
            end repeat
            set result to text 2 thru end of result as string -- remove the first comma
            set result to "[" & result & "]"
            return result
          end tell
          `);
        if (cancelled) return;
        setNotes(JSON.parse(notesResult));
      } catch (error) {
        if (!cancelled) console.error("Failed to fetch notes:", error);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    fetchNotes();
    return () => {
      cancelled = true;
    };
  }, [searchText, isInstalled]);

  function renderFlatNotesList(notes: Note[]) {
    return notes.map((note) => <NoteListItem note={note} key={note.id} />);
  }

  function renderSectionedNotesList(notes: Note[], folders: Folder[]) {
    return (
      <>
        <List.Section title="Favorite Notes">
          {notes
            .filter((note) => note.favorite)
            .map((note) => (
              <NoteListItem note={note} key={note.id} />
            ))}
        </List.Section>
        <List.Section title="Ungrouped">
          {notes
            .filter((note) => !note.favorite && note.folderName == null)
            .map((note) => (
              <NoteListItem note={note} key={note.id} />
            ))}
        </List.Section>
        {folders.map((folder) => (
          <List.Section title={folder.name} key={folder.id}>
            {notes
              .filter((note) => !note.favorite && note.folderId === folder.id)
              .map((note) => (
                <NoteListItem note={note} key={note.id} />
              ))}
          </List.Section>
        ))}
      </>
    );
  }

  function shouldRenderSectionedList(notes: Note[]) {
    // Sectioned list if there is at least one favorite note, or if there are folders with notes
    if (notes.filter((note) => note.favorite).length > 0) {
      return true;
    }
    if (notes.filter((note) => note.folderName != null).length > 0) {
      return true;
    }
    return false;
  }

  if (isInstalled === false) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Download}
          title="Quick Note Is Not Installed"
          description="Install the Quick Note app from the Mac App Store to search your notes"
          actions={
            <ActionPanel>
              <Action.Open title="Get Quick Note" target={quickNoteAppStoreUrl} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List isLoading={isLoading} onSearchTextChange={setSearchText} searchBarPlaceholder="Search notes...">
      {searchText === "" ? (
        <List.EmptyView title="Search Your Notes" description="Type something to find notes" />
      ) : notes.length === 0 && !isLoading ? (
        <List.EmptyView title="No notes were found" description={`No notes match "${searchText}"`} />
      ) : shouldRenderSectionedList(notes) ? (
        renderSectionedNotesList(notes, folders)
      ) : (
        renderFlatNotesList(notes)
      )}
    </List>
  );
}
